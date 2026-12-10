// Narrow, typed C interface exposed to JavaScript. Only primitives and static strings cross the boundary,
// so there is no memory to free on the JS side.
#include <emscripten.h>
#include "engine.hpp"

extern "C" {
EMSCRIPTEN_KEEPALIVE int sh_engine_add(int a, int b) { return studyhaven::add(a, b); }
EMSCRIPTEN_KEEPALIVE const char* sh_engine_version() { return studyhaven::version(); }
}
