//! Which system calls a confined process may make, by seccomp: Landlock
//! limits neither sockets nor changes to a file's mode, owner or times.

use std::io;
use std::os::fd::{FromRawFd, OwnedFd};

use crate::{checked, Allowed, Sockets};

/// Refuses this process the system calls [`rules`] lists.
///
/// Returns where the kernel asks about each file opened to read, for
/// [`crate::own_maps`] to answer. Until it does, the call waits.
pub fn confine(allowed: &Allowed) -> io::Result<OwnedFd> {
    let filter = compiled(&rules(allowed));
    let program = libc::sock_fprog {
        len: filter.len() as libc::c_ushort,
        filter: filter.as_ptr().cast_mut(),
    };
    // SAFETY: `program` points at `filter`, and both outlive the call, which
    // copies them.
    let asking = checked(unsafe {
        libc::syscall(
            libc::SYS_seccomp,
            libc::SECCOMP_SET_MODE_FILTER,
            ASKING,
            &raw const program,
        )
    })?;
    // SAFETY: the call returned a new descriptor, which nothing else holds.
    Ok(unsafe { OwnedFd::from_raw_fd(asking as i32) })
}

/// Asks this process's supervisor. A signal a runtime sends its own threads
/// must not start a waiting call again, or it might never end.
const ASKING: libc::c_ulong =
    libc::SECCOMP_FILTER_FLAG_NEW_LISTENER | libc::SECCOMP_FILTER_FLAG_WAIT_KILLABLE_RECV;

/// A system call refused with `errno`, when `when` holds.
struct Rule {
    call: libc::c_long,
    when: When,
    errno: libc::c_int,
}

enum When {
    Always,
    /// Half of an argument, masked, is one of `values`.
    Is(Half, u32, Vec<libc::c_int>),
    /// Half of an argument, masked, is none of `values`.
    IsNot(Half, u32, Vec<libc::c_int>),
    /// The second argument is an `ioctl` request of this type, and none of
    /// these.
    Requests(u8, Vec<u32>),
}

/// Half of a system call's argument, by the argument's index. The kernel
/// reads only the low half of an `int`.
#[derive(Clone, Copy)]
enum Half {
    Low(u32),
    High(u32),
}

/// A socket's type without its flags.
const SOCKET_TYPE: u32 = 0xf;
const WHOLE: u32 = u32::MAX;
/// The flags of `clone` that make a namespace.
const NAMESPACES: u32 = (libc::CLONE_NEWCGROUP
    | libc::CLONE_NEWIPC
    | libc::CLONE_NEWNET
    | libc::CLONE_NEWNS
    | libc::CLONE_NEWPID
    | libc::CLONE_NEWUSER
    | libc::CLONE_NEWUTS) as u32;

fn rules(allowed: &Allowed) -> Vec<Rule> {
    let refused = |calls: &[libc::c_long]| -> Vec<Rule> {
        calls
            .iter()
            .map(|call| Rule {
                call: *call,
                when: When::Always,
                errno: libc::EPERM,
            })
            .collect()
    };
    let mut rules = refused(REFUSED);
    if !allowed.installs {
        rules.extend(refused(OPEN_FILES));
    }
    rules.extend(limiting_others());
    // Not there at all, so callers fall back to calls this can read.
    rules.extend(
        [
            libc::SYS_clone3,
            libc::SYS_io_uring_setup,
            libc::SYS_openat2,
        ]
        .map(|call| Rule {
            call,
            when: When::Always,
            errno: libc::ENOSYS,
        }),
    );
    // Starting a process in namespaces of its own.
    rules.push(Rule {
        call: libc::SYS_clone,
        when: When::IsNot(Half::Low(0), NAMESPACES, vec![0]),
        errno: libc::EPERM,
    });
    // Times by path. A null path changes an open file's.
    rules.extend([Half::Low(1), Half::High(1)].map(|half| Rule {
        call: libc::SYS_utimensat,
        when: When::IsNot(half, WHOLE, vec![0]),
        errno: libc::EPERM,
    }));
    // Typing into the terminal this was started from.
    rules.push(Rule {
        call: libc::SYS_ioctl,
        when: When::Is(
            Half::Low(1),
            WHOLE,
            vec![libc::TIOCSTI as libc::c_int, libc::TIOCLINUX as libc::c_int],
        ),
        errno: libc::EPERM,
    });
    rules.extend(changing_attributes());
    rules.extend(misleading_opens());
    if allowed.sockets != Sockets::Listening {
        // A dev server watches its project. This names files as they are used,
        // in any directory the user can list.
        rules.extend(refused(&[libc::SYS_inotify_add_watch]));
    }
    // As on a filesystem that has none, which programs that copy files expect.
    rules.extend(READ_ATTRIBUTES.iter().map(|call| Rule {
        call: *call,
        when: When::Always,
        errno: libc::EOPNOTSUPP,
    }));
    rules.push(Rule {
        call: libc::SYS_socketpair,
        when: When::IsNot(Half::Low(0), WHOLE, vec![libc::AF_UNIX]),
        errno: libc::EACCES,
    });
    // A connected pair, never one that can be sent somewhere else.
    rules.push(Rule {
        call: libc::SYS_socketpair,
        when: When::IsNot(
            Half::Low(1),
            SOCKET_TYPE,
            vec![libc::SOCK_STREAM, libc::SOCK_SEQPACKET],
        ),
        errno: libc::EACCES,
    });
    rules.extend(socket_rules(allowed.sockets));
    rules
}

/// Limits and priorities of the user's other processes: a limit can kill one.
/// A process may change its own, which it names by 0.
fn limiting_others() -> Vec<Rule> {
    let only = |call, argument, value| Rule {
        call,
        when: When::IsNot(Half::Low(argument), WHOLE, vec![value]),
        errno: libc::EPERM,
    };
    vec![
        only(libc::SYS_prlimit64, 0, 0),
        only(libc::SYS_sched_setaffinity, 0, 0),
        only(libc::SYS_sched_setattr, 0, 0),
        only(libc::SYS_sched_setparam, 0, 0),
        only(libc::SYS_sched_setscheduler, 0, 0),
        only(libc::SYS_setpriority, 0, libc::PRIO_PROCESS as libc::c_int),
        only(libc::SYS_setpriority, 1, 0),
        only(libc::SYS_ioprio_set, 0, IOPRIO_WHO_PROCESS),
        only(libc::SYS_ioprio_set, 1, 0),
    ]
}

/// Opens that do more than Landlock takes them for.
///
/// - To read, and empty the file: refused by Landlock only from version 3.
/// - The fourth access mode, which neither reads nor writes: Landlock allows
///   it on any file, whose mode, times and attributes it can change.
fn misleading_opens() -> Vec<Rule> {
    let opens = [
        (libc::SYS_openat, 2),
        #[cfg(target_arch = "x86_64")]
        (libc::SYS_open, 1),
    ];
    let refused = |mask: libc::c_int, value| {
        opens.map(|(call, flags)| Rule {
            call,
            when: When::Is(Half::Low(flags), mask as u32, vec![value]),
            errno: libc::EACCES,
        })
    };
    [
        refused(
            libc::O_ACCMODE | libc::O_TRUNC,
            libc::O_RDONLY | libc::O_TRUNC,
        ),
        refused(libc::O_ACCMODE, libc::O_ACCMODE),
    ]
    .into_iter()
    .flatten()
    .collect()
}

/// Requests that change a file's attributes, or copy what holds it, through a
/// file open only to read: every one of a filesystem's own but those that read
/// attributes or share a file's blocks, as a copy does.
fn changing_attributes() -> Vec<Rule> {
    // `linux/fs.h`, `linux/fiemap.h`.
    const GET_FLAGS: u32 = 0x8008_6601;
    const EXTENTS: u32 = 0xc020_660b;
    const GET_ATTRIBUTES: u32 = 0x801c_581f;
    const CLONE: u32 = 0x4004_9409;
    const CLONE_RANGE: u32 = 0x4020_940d;
    const BTRFS: u8 = 0x94;
    const BCACHEFS: u8 = 0xbc;
    const F2FS: u8 = 0xf5;
    const FAT: u8 = b'r';
    [
        (b'f', vec![GET_FLAGS, EXTENTS]),
        (b'v', vec![]),
        (b'X', vec![GET_ATTRIBUTES]),
        (BTRFS, vec![CLONE, CLONE_RANGE]),
        (BCACHEFS, vec![]),
        (F2FS, vec![]),
        (FAT, vec![]),
    ]
    .into_iter()
    .map(|(kind, harmless)| Rule {
        call: libc::SYS_ioctl,
        when: When::Requests(kind, harmless),
        errno: libc::EPERM,
    })
    .collect()
}

fn socket_rules(sockets: Sockets) -> Vec<Rule> {
    let socket = |when| Rule {
        call: libc::SYS_socket,
        when,
        errno: libc::EACCES,
    };
    let no_connecting = Rule {
        call: libc::SYS_connect,
        when: When::Always,
        errno: libc::EACCES,
    };
    match sockets {
        Sockets::None => vec![socket(When::Always), no_connecting],
        Sockets::Internet => vec![socket(When::IsNot(
            Half::Low(0),
            WHOLE,
            vec![libc::AF_INET, libc::AF_INET6],
        ))],
        Sockets::Listening => vec![
            socket(When::IsNot(Half::Low(0), WHOLE, vec![libc::AF_UNIX])),
            // A datagram socket sends without connecting.
            socket(When::IsNot(
                Half::Low(1),
                SOCKET_TYPE,
                vec![libc::SOCK_STREAM],
            )),
            no_connecting,
        ],
    }
}

// `linux/ioprio.h`.
const IOPRIO_WHO_PROCESS: libc::c_int = 1;

/// Calls that change the mode, owner, times or attributes of an open file,
/// which may be one it can only read.
const OPEN_FILES: &[libc::c_long] = &[
    libc::SYS_fchmod,
    libc::SYS_fchown,
    libc::SYS_fremovexattr,
    libc::SYS_fsetxattr,
    libc::SYS_utimensat,
];

// Newer than the C library's own list.
const SYS_FCHMODAT2: libc::c_long = 452;
const SYS_SETXATTRAT: libc::c_long = 463;
const SYS_REMOVEXATTRAT: libc::c_long = 466;
const SYS_FILE_SETATTR: libc::c_long = 469;
const SYS_GETXATTRAT: libc::c_long = 464;
const SYS_LISTXATTRAT: libc::c_long = 465;

/// Calls that read any file's attributes by its path, such as where it was
/// downloaded from.
const READ_ATTRIBUTES: &[libc::c_long] = &[
    libc::SYS_getxattr,
    libc::SYS_lgetxattr,
    libc::SYS_listxattr,
    libc::SYS_llistxattr,
    SYS_GETXATTRAT,
    SYS_LISTXATTRAT,
];

/// Calls refused whatever their arguments.
const REFUSED: &[libc::c_long] = &[
    // A file's mode, owner and attributes, by its path.
    #[cfg(target_arch = "x86_64")]
    libc::SYS_chmod,
    libc::SYS_fchmodat,
    SYS_FCHMODAT2,
    #[cfg(target_arch = "x86_64")]
    libc::SYS_chown,
    #[cfg(target_arch = "x86_64")]
    libc::SYS_lchown,
    libc::SYS_fchownat,
    libc::SYS_setxattr,
    libc::SYS_lsetxattr,
    SYS_SETXATTRAT,
    libc::SYS_removexattr,
    libc::SYS_lremovexattr,
    SYS_REMOVEXATTRAT,
    SYS_FILE_SETATTR,
    #[cfg(target_arch = "x86_64")]
    libc::SYS_utime,
    #[cfg(target_arch = "x86_64")]
    libc::SYS_utimes,
    #[cfg(target_arch = "x86_64")]
    libc::SYS_futimesat,
    libc::SYS_truncate,
    // The user's keyring.
    libc::SYS_add_key,
    libc::SYS_keyctl,
    libc::SYS_request_key,
    // Parts of the kernel a build has no use for.
    libc::SYS_bpf,
    libc::SYS_fanotify_init,
    libc::SYS_perf_event_open,
    libc::SYS_setns,
    libc::SYS_unshare,
    libc::SYS_userfaultfd,
    // Memory, queues and semaphores the user's programs share.
    libc::SYS_mq_open,
    libc::SYS_mq_unlink,
    libc::SYS_msgctl,
    libc::SYS_msgget,
    libc::SYS_msgrcv,
    libc::SYS_msgsnd,
    libc::SYS_semctl,
    libc::SYS_semget,
    libc::SYS_semop,
    libc::SYS_semtimedop,
    libc::SYS_shmat,
    libc::SYS_shmctl,
    libc::SYS_shmget,
];

#[cfg(target_arch = "x86_64")]
const ARCHITECTURE: u32 = 0xc000_003e;
#[cfg(target_arch = "aarch64")]
const ARCHITECTURE: u32 = 0xc000_00b7;

/// On x86-64, set in the number of a call by the x32 interface, which
/// reaches the same calls by other numbers.
const X32: u32 = 0x4000_0000;

// Where `seccomp_data` holds each field.
const NUMBER: u32 = 0;
const ARCH: u32 = 4;
const ARGUMENTS: u32 = 16;

/// The filter that refuses what `rules` do and allows everything else.
fn compiled(rules: &[Rule]) -> Vec<libc::sock_filter> {
    let mut filter = vec![
        load(ARCH),
        jump(libc::BPF_JEQ, ARCHITECTURE, 1, 0),
        refuse(libc::ENOSYS),
        load(NUMBER),
        jump(libc::BPF_JGE, X32, 0, 1),
        refuse(libc::ENOSYS),
    ];
    for rule in rules {
        let checks = checks(rule);
        filter.push(load(NUMBER));
        filter.push(jump(libc::BPF_JEQ, rule.call as u32, 0, checks.len() as u8));
        filter.extend(checks);
    }
    filter.extend(asking_about_reads());
    filter.push(statement(
        libc::BPF_RET | libc::BPF_K,
        libc::SECCOMP_RET_ALLOW,
    ));
    filter
}

/// Asks about each file opened to read, once no rule refuses it.
fn asking_about_reads() -> [libc::sock_filter; 6] {
    [
        load(NUMBER),
        jump(libc::BPF_JEQ, libc::SYS_openat as u32, 0, 4),
        load(Half::Low(2).offset()),
        statement(
            libc::BPF_ALU | libc::BPF_AND | libc::BPF_K,
            (libc::O_ACCMODE | libc::O_DIRECTORY) as u32,
        ),
        jump(libc::BPF_JEQ, libc::O_RDONLY as u32, 0, 1),
        statement(libc::BPF_RET | libc::BPF_K, libc::SECCOMP_RET_USER_NOTIF),
    ]
}

/// What runs once a call is `rule`'s: refuses it, or falls through.
fn checks(rule: &Rule) -> Vec<libc::sock_filter> {
    let refusal = refuse(rule.errno);
    let (half, mask, values, refused_if_found) = match &rule.when {
        When::Always => return vec![refusal],
        When::Is(half, mask, values) => (half, mask, values, true),
        When::IsNot(half, mask, values) => (half, mask, values, false),
        When::Requests(kind, harmless) => return requests(*kind, harmless, refusal),
    };
    let mut checks = vec![
        load(half.offset()),
        statement(libc::BPF_ALU | libc::BPF_AND | libc::BPF_K, *mask),
    ];
    for (index, value) in values.iter().enumerate() {
        // The comparisons left, then past the refusal or onto it.
        let left = (values.len() - index - 1) as u8;
        checks.push(jump(libc::BPF_JEQ, *value as u32, left + 1, 0));
    }
    if refused_if_found {
        checks.push(jump(libc::BPF_JA, 1, 0, 0));
    }
    checks.push(refusal);
    checks
}

/// Refuses an `ioctl` request of type `kind` that isn't `harmless`.
fn requests(kind: u8, harmless: &[u32], refusal: libc::sock_filter) -> Vec<libc::sock_filter> {
    const TYPE: u32 = 0xff00;
    let request = Half::Low(1).offset();
    let mut checks = vec![
        load(request),
        statement(libc::BPF_ALU | libc::BPF_AND | libc::BPF_K, TYPE),
        // Another type skips the rest: a load, a comparison each, the refusal.
        jump(
            libc::BPF_JEQ,
            u32::from(kind) << 8,
            0,
            harmless.len() as u8 + 2,
        ),
        load(request),
    ];
    for (index, one) in harmless.iter().enumerate() {
        let left = (harmless.len() - index - 1) as u8;
        checks.push(jump(libc::BPF_JEQ, *one, left + 1, 0));
    }
    checks.push(refusal);
    checks
}

impl Half {
    /// Where `seccomp_data` holds it, on a little-endian machine.
    fn offset(self) -> u32 {
        match self {
            Self::Low(argument) => ARGUMENTS + 8 * argument,
            Self::High(argument) => ARGUMENTS + 8 * argument + 4,
        }
    }
}

fn load(offset: u32) -> libc::sock_filter {
    statement(libc::BPF_LD | libc::BPF_W | libc::BPF_ABS, offset)
}

fn refuse(errno: libc::c_int) -> libc::sock_filter {
    statement(
        libc::BPF_RET | libc::BPF_K,
        libc::SECCOMP_RET_ERRNO | errno as u32,
    )
}

fn statement(code: u32, k: u32) -> libc::sock_filter {
    libc::sock_filter {
        code: code as u16,
        jt: 0,
        jf: 0,
        k,
    }
}

/// Compares the loaded value with `k`, then skips `jt` or `jf` instructions.
/// `BPF_JA` skips `k`.
fn jump(comparison: u32, k: u32, jt: u8, jf: u8) -> libc::sock_filter {
    libc::sock_filter {
        code: (libc::BPF_JMP | comparison | libc::BPF_K) as u16,
        jt,
        jf,
        k,
    }
}
