#pragma once

#include <cstddef>
#include <memory>
#include <vector>
#include <stdexcept>

namespace trading {

// ============================================================================
// Object Pool
// ============================================================================
// Lock-free object pool for zero-allocation on the hot path.
// Pre-allocates a fixed number of objects at construction time.
// Allocation and deallocation are O(1) operations.
//
// Design decisions:
// - Single-threaded (matching engine runs on one thread)
// - Fixed capacity (no dynamic growth to avoid latency spikes)
// - Uses a free list for O(1) allocation/deallocation

template <typename T>
class ObjectPool {
public:
    explicit ObjectPool(size_t capacity)
        : capacity_(capacity)
        , size_(0) {
        if (capacity_ == 0) {
            throw std::invalid_argument("ObjectPool capacity must be > 0");
        }

        // Allocate contiguous memory block
        storage_ = std::make_unique<StorageBlock[]>(capacity_);

        // Initialize free list (all slots are free initially)
        free_list_.reserve(capacity_);
        for (size_t i = 0; i < capacity_; ++i) {
            free_list_.push_back(&storage_[i]);
        }
    }

    // Disable copy (pool owns its memory)
    ObjectPool(const ObjectPool&) = delete;
    ObjectPool& operator=(const ObjectPool&) = delete;

    // Enable move
    ObjectPool(ObjectPool&&) = default;
    ObjectPool& operator=(ObjectPool&&) = default;

    ~ObjectPool() = default;

    // Allocate an object from the pool
    // Returns nullptr if pool is exhausted
    [[nodiscard]] T* allocate() {
        if (free_list_.empty()) {
            return nullptr;  // Pool exhausted
        }

        StorageBlock* block = free_list_.back();
        free_list_.pop_back();
        ++size_;

        // Construct object in-place
        return new (block->data()) T();
    }

    // Allocate and construct with arguments
    template <typename... Args>
    [[nodiscard]] T* allocate(Args&&... args) {
        if (free_list_.empty()) {
            return nullptr;  // Pool exhausted
        }

        StorageBlock* block = free_list_.back();
        free_list_.pop_back();
        ++size_;

        // Construct object in-place with provided arguments
        return new (block->data()) T(std::forward<Args>(args)...);
    }

    // Return an object to the pool
    void deallocate(T* ptr) {
        if (ptr == nullptr) {
            return;
        }

        // Call destructor
        ptr->~T();

        // Return block to free list
        StorageBlock* block = reinterpret_cast<StorageBlock*>(ptr);
        free_list_.push_back(block);
        --size_;
    }

    // Current number of allocated objects
    [[nodiscard]] size_t size() const { return size_; }

    // Maximum capacity
    [[nodiscard]] size_t capacity() const { return capacity_; }

    // Number of available slots
    [[nodiscard]] size_t available() const { return capacity_ - size_; }

    // Check if pool is empty (no objects allocated)
    [[nodiscard]] bool empty() const { return size_ == 0; }

    // Check if pool is full (no more allocations possible)
    [[nodiscard]] bool full() const { return free_list_.empty(); }

    // Reset pool (deallocate all objects)
    void reset() {
        free_list_.clear();
        for (size_t i = 0; i < capacity_; ++i) {
            free_list_.push_back(&storage_[i]);
        }
        size_ = 0;
    }

private:
    // Storage block with proper alignment for type T
    struct alignas(alignof(T)) StorageBlock {
        std::byte storage[sizeof(T)];

        T* data() {
            return reinterpret_cast<T*>(storage);
        }
    };

    size_t capacity_;
    size_t size_;
    std::unique_ptr<StorageBlock[]> storage_;
    std::vector<StorageBlock*> free_list_;
};

// ============================================================================
// Pool Deleter
// ============================================================================
// Custom deleter for use with std::unique_ptr to automatically return
// objects to the pool when they go out of scope.

template <typename T>
class PoolDeleter {
public:
    explicit PoolDeleter(ObjectPool<T>* pool) : pool_(pool) {}

    void operator()(T* ptr) const {
        if (pool_ && ptr) {
            pool_->deallocate(ptr);
        }
    }

private:
    ObjectPool<T>* pool_;
};

// Convenience type alias
template <typename T>
using PoolPtr = std::unique_ptr<T, PoolDeleter<T>>;

// Helper function to create a pool-managed unique_ptr
template <typename T, typename... Args>
PoolPtr<T> make_pooled(ObjectPool<T>& pool, Args&&... args) {
    T* ptr = pool.allocate(std::forward<Args>(args)...);
    return PoolPtr<T>(ptr, PoolDeleter<T>(&pool));
}

}  // namespace trading
