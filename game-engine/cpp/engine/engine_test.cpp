#include <cstring>
#include <iostream>
#include "engine.hpp"

int main() {
    if (studyhaven::add(2, 3) != 5) { std::cerr << "add failed\n"; return 1; }
    if (std::strcmp(studyhaven::version(), "0.1.0") != 0) { std::cerr << "version failed\n"; return 1; }
    std::cout << "engine tests passed\n";
    return 0;
}
