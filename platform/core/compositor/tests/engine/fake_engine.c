// A stand-in for libdomicile_engine.so, played by the test.
//
// It joins the test's socket as the engine joins the browser's, takes orders
// from it a line at a time, and says there what the compositor asked for. As
// the engine does, it takes a window in memory only while it composites in
// memory, and a dmabuf only while it does not. See `mod.rs` beside this.

#include <pthread.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <unistd.h>

#include "domicile_engine.h"

struct DomicileEngine {
  int socket;
  pthread_t thread;
  DomicileEngineCallbacks callbacks;
  int in_memory;
  // Whether it takes no buffer of either kind.
  int takes_nothing;
  DomicileSurfaceId last_surface;
  DomicileBufferId last_buffer;
  // The order being read, up to its newline.
  char order[128];
  size_t length;
};

static void say(DomicileEngine* engine, const char* format, ...) {
  char line[256];
  va_list arguments;
  va_start(arguments, format);
  const int length = vsnprintf(line, sizeof(line), format, arguments);
  va_end(arguments);
  // A test that is over is gone, and the compositor is about to be.
  (void)send(engine->socket, line, (size_t)length, MSG_NOSIGNAL);
}

static void obey(DomicileEngine* engine, const char* order) {
  void* user_data = engine->callbacks.user_data;
  int in_memory;
  unsigned surface, width, height;
  unsigned long long box;
  if (sscanf(order, "compositing %d", &in_memory) == 1) {
    engine->in_memory = in_memory;
    engine->callbacks.compositing(user_data, in_memory);
  } else if (sscanf(order, "configure %u %u %u %llu", &surface, &width, &height,
                    &box) == 4) {
    engine->callbacks.configure_zoomed(user_data, surface, width, height, 1.0,
                                       1.0, box);
  } else if (strcmp(order, "take nothing") == 0) {
    engine->takes_nothing = 1;
  } else if (strcmp(order, "disconnected") == 0) {
    engine->callbacks.disconnected(user_data);
  } else {
    fprintf(stderr, "fake engine: no such order: %s\n", order);
    abort();
  }
}

// The compositor raises the priority of the engine's thread, so there is one.
static void* idle(void* unused) {
  (void)unused;
  while (pause() == -1) {
  }
  return NULL;
}

DomicileEngine* domicile_engine_connect(const char* socket_path,
                                        DomicileEngineCallbacks callbacks) {
  struct sockaddr_un address = {.sun_family = AF_UNIX};
  strncpy(address.sun_path, socket_path, sizeof(address.sun_path) - 1);
  const int fd = socket(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0);
  if (connect(fd, (struct sockaddr*)&address, sizeof(address)) != 0) {
    perror("fake engine: connect");
    close(fd);
    return NULL;
  }
  DomicileEngine* engine = calloc(1, sizeof(*engine));
  engine->socket = fd;
  engine->callbacks = callbacks;
  if (pthread_create(&engine->thread, NULL, idle, NULL) != 0 ||
      pthread_setname_np(engine->thread, "domicile-engine") != 0) {
    abort();
  }
  return engine;
}

void domicile_engine_destroy(DomicileEngine* engine) {
  pthread_cancel(engine->thread);
  pthread_join(engine->thread, NULL);
  close(engine->socket);
  free(engine);
}

int domicile_engine_fd(DomicileEngine* engine) {
  return engine->socket;
}

void domicile_engine_dispatch(DomicileEngine* engine) {
  char byte;
  while (recv(engine->socket, &byte, 1, MSG_DONTWAIT) == 1) {
    if (byte != '\n') {
      if (engine->length + 1 == sizeof(engine->order)) {
        abort();
      }
      engine->order[engine->length++] = byte;
      continue;
    }
    engine->order[engine->length] = '\0';
    engine->length = 0;
    obey(engine, engine->order);
  }
}

void domicile_input_configure(DomicileEngine* engine, const char* config) {
  (void)engine;
  (void)config;
}

DomicileSurfaceId domicile_surface_create(DomicileEngine* engine,
                                          const char* app_id) {
  say(engine, "created %u %s\n", ++engine->last_surface, app_id);
  return engine->last_surface;
}

DomicileBufferId domicile_surface_import(DomicileEngine* engine,
                                         DomicileSurfaceId surface,
                                         const DomicileDmabuf* dmabuf) {
  (void)dmabuf;
  if (engine->in_memory || engine->takes_nothing) {
    say(engine, "refused %u dmabuf\n", surface);
    return 0;
  }
  return ++engine->last_buffer;
}

DomicileBufferId domicile_surface_import_shm(DomicileEngine* engine,
                                             DomicileSurfaceId surface,
                                             const DomicileShmBuffer* buffer) {
  if (!engine->in_memory || engine->takes_nothing) {
    say(engine, "refused %u memory\n", surface);
    return 0;
  }
  say(engine, "imported %u %ux%u\n", surface, buffer->width, buffer->height);
  return ++engine->last_buffer;
}

void domicile_surface_submit_transformed(DomicileEngine* engine,
                                         DomicileSurfaceId surface,
                                         DomicileBufferId buffer,
                                         int32_t crop_x,
                                         int32_t crop_y,
                                         int32_t crop_width,
                                         int32_t crop_height,
                                         int32_t damage_x,
                                         int32_t damage_y,
                                         int32_t damage_width,
                                         int32_t damage_height,
                                         uint64_t box,
                                         DomicileBufferTransform transform) {
  (void)buffer;
  (void)damage_x;
  (void)damage_y;
  (void)damage_width;
  (void)damage_height;
  (void)transform;
  if (box == DOMICILE_NEWEST_BOX) {
    say(engine, "shown %u %d,%d %dx%d at the newest box\n", surface, crop_x,
        crop_y, crop_width, crop_height);
  } else {
    say(engine, "shown %u %d,%d %dx%d at box %llu\n", surface, crop_x, crop_y,
        crop_width, crop_height, (unsigned long long)box);
  }
}
