//! What the keyring keeps: the user's ChatGPT sign-in, its token renewed as it
//! runs out, and their API keys.

use std::collections::BTreeMap;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::http::{Endpoints, Http};
use crate::keyring::Keyring;
use crate::provider::Provider;
use crate::signin::{bytes, told};
use crate::Failure;

/// How long before a token runs out it is renewed, so none runs out on the
/// way.
const EARLY: Duration = Duration::from_secs(2 * 60);

/// This computer, as OpenAI knows it. Kept when the user signs out, so
/// signing in again adds no second one to their account.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Install {
    /// A name of this computer's own, random.
    pub host: String,
    /// The client id OpenAI gave it, once it has.
    pub client: Option<String>,
}

impl Install {
    fn new() -> Install {
        let mut id: [u8; 16] = bytes();
        // A version 4 UUID, as RFC 9562 lays it out.
        id[6] = id[6] & 0x0f | 0x40;
        id[8] = id[8] & 0x3f | 0x80;
        let hex: String = id.iter().map(|byte| format!("{byte:02x}")).collect();
        Install {
            host: format!(
                "urn:uuid:{}-{}-{}-{}-{}",
                &hex[..8],
                &hex[8..12],
                &hex[12..16],
                &hex[16..20],
                &hex[20..]
            ),
            client: None,
        }
    }
}

/// A signed-in user.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Account {
    client: String,
    /// Who they are, for Settings.
    pub email: Option<String>,
    token: String,
    /// When `token` runs out, in seconds since 1970.
    ends: u64,
    /// Buys the next token, once.
    refresh: String,
}

impl Account {
    /// The account a token endpoint's `answer` gives `client`.
    pub fn from_answer(
        client: &str,
        email: Option<&str>,
        answer: &Value,
    ) -> Result<Account, Failure> {
        let text = |name: &str| {
            answer[name]
                .as_str()
                .map(str::to_string)
                .ok_or_else(|| Failure::Refused(format!("OpenAI: its answer has no {name}")))
        };
        let lasts = answer["expires_in"]
            .as_u64()
            .ok_or_else(|| Failure::Refused("OpenAI: its answer has no expires_in".into()))?;
        Ok(Account {
            client: client.to_string(),
            email: email.map(str::to_string),
            token: text("access_token")?,
            ends: now() + lasts,
            refresh: text("refresh_token")?,
        })
    }
}

/// What the keyring keeps.
#[derive(Clone, Serialize, Deserialize)]
struct Kept {
    install: Install,
    account: Option<Account>,
    /// The user's API keys.
    #[serde(default)]
    keys: BTreeMap<Provider, String>,
}

/// The sign-in, for every part of the assistant.
pub struct Accounts<K> {
    keyring: K,
    http: Http,
    endpoints: Endpoints,
    /// What the keyring keeps, once read. Held through a renewal, as a
    /// refresh token works once: two renewals at the same time would end the
    /// sign-in.
    kept: Mutex<Option<Kept>>,
}

impl<K: Keyring> Accounts<K> {
    pub fn new(keyring: K, endpoints: Endpoints) -> Accounts<K> {
        Accounts {
            keyring,
            http: Http::default(),
            endpoints,
            kept: Mutex::default(),
        }
    }

    /// The client to reach the providers with.
    pub fn http(&self) -> &Http {
        &self.http
    }

    /// Where they are.
    pub fn endpoints(&self) -> &Endpoints {
        &self.endpoints
    }

    /// Who is signed in: `None` for nobody, `Some(None)` for someone OpenAI
    /// gave no address for.
    pub fn who(&self) -> Result<Option<Option<String>>, Failure> {
        let mut kept = self.lock();
        Ok(self
            .read(&mut kept)?
            .account
            .as_ref()
            .map(|account| account.email.clone()))
    }

    /// Whose API keys the user has.
    pub fn keys(&self) -> Result<Vec<Provider>, Failure> {
        let mut kept = self.lock();
        Ok(self.read(&mut kept)?.keys.keys().copied().collect())
    }

    /// The user's key for `provider`.
    pub fn key(&self, provider: Provider) -> Result<String, Failure> {
        let mut kept = self.lock();
        self.read(&mut kept)?
            .keys
            .get(&provider)
            .cloned()
            .ok_or_else(|| Failure::Key(format!("{} has no API key", provider.name())))
    }

    /// Keeps `key` for `provider`, or forgets the one it has.
    pub fn set_key(&self, provider: Provider, key: Option<&str>) -> Result<(), Failure> {
        let mut kept = self.lock();
        let mut next = self.read(&mut kept)?.clone();
        match key {
            Some(key) => next.keys.insert(provider, key.to_string()),
            None => next.keys.remove(&provider),
        };
        self.keyring.write(&written(&next))?;
        *kept = Some(next);
        Ok(())
    }

    /// This computer, for a sign-in.
    pub fn install(&self) -> Result<Install, Failure> {
        let mut kept = self.lock();
        Ok(self.read(&mut kept)?.install.clone())
    }

    /// Keeps `account`, just signed in.
    pub fn signed_in(&self, account: Account) -> Result<(), Failure> {
        let mut kept = self.lock();
        let mut next = self.read(&mut kept)?.clone();
        next.install.client = Some(account.client.clone());
        next.account = Some(account);
        self.keep(&mut kept, next)
    }

    /// Forgets the user, answering whom, for [`Accounts::revoke`].
    pub fn sign_out(&self) -> Result<Option<Account>, Failure> {
        let mut kept = self.lock();
        let mut next = self.read(&mut kept)?.clone();
        let account = next.account.take();
        if account.is_some() {
            self.keep(&mut kept, next)?;
        }
        Ok(account)
    }

    /// Tells OpenAI that `account`, already forgotten here, is signed out.
    pub fn revoke(&self, account: &Account) -> Result<(), Failure> {
        let (status, answer) = self.http.form(
            &self.endpoints.revoke,
            &[
                ("client_id", &account.client),
                ("token", &account.refresh),
                ("token_type_hint", "refresh_token"),
            ],
        )?;
        match status {
            200 => Ok(()),
            status => Err(told(status, &answer)),
        }
    }

    /// A token good for a request made now.
    pub fn token(&self) -> Result<String, Failure> {
        let mut kept = self.lock();
        let mut next = self.read(&mut kept)?.clone();
        let account = next.account.take().ok_or(Failure::SignedOut)?;
        if account.ends > now() + EARLY.as_secs() {
            return Ok(account.token);
        }
        let (status, answer) = self.http.form(
            &self.endpoints.token,
            &[
                ("grant_type", "refresh_token"),
                ("client_id", &account.client),
                ("refresh_token", &account.refresh),
            ],
        )?;
        if status == 200 {
            let renewed = Account::from_answer(&account.client, account.email.as_deref(), &answer)?;
            let token = renewed.token.clone();
            next.account = Some(renewed);
            self.keep(&mut kept, next)?;
            Ok(token)
        } else if answer["error"] == "invalid_grant" {
            // It ran out, was used, or the user ended it on OpenAI's site.
            self.keep(&mut kept, next)?;
            Err(Failure::SignedOut)
        } else {
            Err(told(status, &answer))
        }
    }

    fn lock(&self) -> MutexGuard<'_, Option<Kept>> {
        self.kept.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// What the keyring keeps, read from it the first time.
    fn read<'a>(&self, kept: &'a mut Option<Kept>) -> Result<&'a Kept, Failure> {
        if kept.is_none() {
            let read = match self.keyring.read()? {
                Some(text) => serde_json::from_str(&text)
                    .map_err(|why| Failure::Keyring(format!("it kept something else: {why}")))?,
                None => Kept {
                    install: Install::new(),
                    account: None,
                    keys: BTreeMap::new(),
                },
            };
            *kept = Some(read);
        }
        Ok(kept.as_ref().expect("just read"))
    }

    fn keep(&self, kept: &mut Option<Kept>, next: Kept) -> Result<(), Failure> {
        let text = written(&next);
        // Even when the keyring refuses it: a used refresh token is no good.
        *kept = Some(next);
        self.keyring.write(&text)
    }
}

fn written(kept: &Kept) -> String {
    serde_json::to_string(kept).expect("it is plain data")
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("it is after 1970")
        .as_secs()
}
