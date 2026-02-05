cmake_minimum_required(VERSION 3.18)
project(trading_engine VERSION 1.0.0 LANGUAGES CXX)

# ============================================================================
# Build Options
# ============================================================================

option(BUILD_TESTS "Build unit tests" ON)
option(BUILD_PYTHON "Build Python bindings" ON)
option(BUILD_BENCHMARK "Build benchmark tool" ON)
option(ENABLE_LTO "Enable Link Time Optimization" ON)

# ============================================================================
# C++ Standard and Compiler Settings
# ============================================================================

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(CMAKE_EXPORT_COMPILE_COMMANDS ON)

# Position independent code (required for shared library)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

# ============================================================================
# Compiler Flags
# ============================================================================

if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang|AppleClang")
    # Common flags
    add_compile_options(
        -Wall
        -Wextra
        -Wpedantic
        -Wconversion
        -Wshadow
        -Wformat=2
    )

    # Release optimizations
    set(CMAKE_CXX_FLAGS_RELEASE "-O3 -DNDEBUG")

    # Architecture-specific optimizations (if not cross-compiling)
    if(NOT CMAKE_CROSSCOMPILING)
        # Use native CPU features for maximum performance
        include(CheckCXXCompilerFlag)
        check_cxx_compiler_flag("-march=native" COMPILER_SUPPORTS_MARCH_NATIVE)
        if(COMPILER_SUPPORTS_MARCH_NATIVE)
            set(CMAKE_CXX_FLAGS_RELEASE "${CMAKE_CXX_FLAGS_RELEASE} -march=native")
        endif()
    endif()

    # Link Time Optimization
    if(ENABLE_LTO)
        include(CheckIPOSupported)
        check_ipo_supported(RESULT LTO_SUPPORTED OUTPUT LTO_ERROR)
        if(LTO_SUPPORTED)
            set(CMAKE_INTERPROCEDURAL_OPTIMIZATION_RELEASE TRUE)
            message(STATUS "LTO enabled for Release build")
        else()
            message(WARNING "LTO not supported: ${LTO_ERROR}")
        endif()
    endif()

    # Debug flags
    set(CMAKE_CXX_FLAGS_DEBUG "-g -O0 -fsanitize=address,undefined")
    set(CMAKE_LINKER_FLAGS_DEBUG "-fsanitize=address,undefined")

elseif(MSVC)
    add_compile_options(
        /W4
        /permissive-
    )
    set(CMAKE_CXX_FLAGS_RELEASE "/O2 /DNDEBUG")
endif()

# ============================================================================
# Core Library
# ============================================================================

add_library(trading_engine_core STATIC
    src/order_book.cpp
    src/matching_engine.cpp
)

target_include_directories(trading_engine_core
    PUBLIC
        $<BUILD_INTERFACE:${CMAKE_CURRENT_SOURCE_DIR}/include>
        $<INSTALL_INTERFACE:include>
)

# ============================================================================
# Python Bindings (pybind11)
# ============================================================================

if(BUILD_PYTHON)
    # Find Python first
    find_package(Python3 COMPONENTS Interpreter Development REQUIRED)

    # Try to find pybind11
    find_package(pybind11 CONFIG QUIET)

    if(NOT pybind11_FOUND)
        # Fetch pybind11 if not found
        include(FetchContent)
        FetchContent_Declare(
            pybind11
            GIT_REPOSITORY https://github.com/pybind/pybind11.git
            GIT_TAG        v2.11.1
        )
        FetchContent_MakeAvailable(pybind11)
    endif()

    pybind11_add_module(trading_engine
        bindings/python_bindings.cpp
    )

    target_link_libraries(trading_engine PRIVATE trading_engine_core)

    # Set output name (removes lib prefix on Unix)
    set_target_properties(trading_engine PROPERTIES
        OUTPUT_NAME "trading_engine"
    )

    message(STATUS "Python bindings will be built")
endif()

# ============================================================================
# Unit Tests (Google Test)
# ============================================================================

if(BUILD_TESTS)
    enable_testing()

    # Fetch Google Test
    include(FetchContent)
    FetchContent_Declare(
        googletest
        GIT_REPOSITORY https://github.com/google/googletest.git
        GIT_TAG        v1.14.0
    )
    # Prevent overriding parent project's compiler/linker settings on Windows
    set(gtest_force_shared_crt ON CACHE BOOL "" FORCE)
    FetchContent_MakeAvailable(googletest)

    add_executable(trading_engine_tests
        tests/test_matching.cpp
    )

    target_link_libraries(trading_engine_tests
        PRIVATE
            trading_engine_core
            GTest::gtest_main
    )

    include(GoogleTest)
    gtest_discover_tests(trading_engine_tests)

    message(STATUS "Unit tests will be built")
endif()

# ============================================================================
# Installation
# ============================================================================

include(GNUInstallDirs)

install(TARGETS trading_engine_core
    EXPORT trading_engine_targets
    LIBRARY DESTINATION ${CMAKE_INSTALL_LIBDIR}
    ARCHIVE DESTINATION ${CMAKE_INSTALL_LIBDIR}
)

install(DIRECTORY include/
    DESTINATION ${CMAKE_INSTALL_INCLUDEDIR}
)

if(BUILD_PYTHON)
    # Install Python module to site-packages
    install(TARGETS trading_engine
        LIBRARY DESTINATION ${Python3_SITEARCH}
    )
endif()

# ============================================================================
# Summary
# ============================================================================

message(STATUS "")
message(STATUS "=== Trading Engine Build Configuration ===")
message(STATUS "Build type:        ${CMAKE_BUILD_TYPE}")
message(STATUS "C++ Standard:      ${CMAKE_CXX_STANDARD}")
message(STATUS "Build tests:       ${BUILD_TESTS}")
message(STATUS "Build Python:      ${BUILD_PYTHON}")
message(STATUS "Enable LTO:        ${ENABLE_LTO}")
message(STATUS "")
