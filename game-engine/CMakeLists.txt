cmake_minimum_required(VERSION 3.16)
project(study_haven_engine LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_library(engine STATIC cpp/engine/engine.cpp)
target_include_directories(engine PUBLIC cpp/engine)

if(EMSCRIPTEN)
  # WebAssembly build: emcmake cmake -S game-engine -B game-engine/build-wasm
  add_executable(engine_wasm cpp/bindings/bindings.cpp)
  target_link_libraries(engine_wasm PRIVATE engine)
  set_target_properties(engine_wasm PROPERTIES
    OUTPUT_NAME engine
    SUFFIX ".js"
    RUNTIME_OUTPUT_DIRECTORY ${CMAKE_SOURCE_DIR}/../frontend/public/wasm
    LINK_FLAGS "-sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=web -sEXPORT_NAME=createEngineModule -sEXPORTED_FUNCTIONS=_sh_engine_add,_sh_engine_version -sEXPORTED_RUNTIME_METHODS=cwrap,UTF8ToString")
else()
  # Native build for fast unit tests
  enable_testing()
  add_executable(engine_test cpp/engine/engine_test.cpp)
  target_link_libraries(engine_test PRIVATE engine)
  add_test(NAME engine_test COMMAND engine_test)
endif()
