import { collect } from './build';
import type { Lesson } from '../lesson.types';

/** Module 6, Process Synchronization. Simple English; every topic says what its lab shows. */
export const m06 = collect(<Lesson[]>[
  {
    "topicId": "m06-race-conditions",
    "intro": "A race condition happens when two threads use the same data at the same time and the result depends on the exact order in which their instructions run. The result can be wrong only sometimes, which makes the bug hard to find.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of two people updating the same shopping list on paper. Both read “3 apples”, both decide to add one, and both write “4 apples”. They wanted 5. One update was lost because they did not take turns."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "A line like counter++ looks like one action, but the CPU does it in three instructions: load the value into a register, add 1, store it back. The scheduler can switch threads between any two instructions, and on a multicore CPU two threads run at once. If one thread runs between another’s load and store, both work on the old value."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "counter = 0. Threads A and B each run counter++.",
          "**A loads** 0 into its register r1 and adds 1: r1 = 1. Memory still holds 0.",
          "**B runs all three instructions:** it loads 0, adds 1 and stores 1.",
          "**A stores** its r1 = 1. counter = 1, not 2. B’s update is lost."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Races are among the most common bugs in real programs. On **Linux**, ThreadSanitizer (gcc or clang with -fsanitize=thread) and Helgrind find them; the kernel has KCSAN for its own code. On **Windows**, Visual Studio and Application Verifier help. The fix is always to make the update atomic or protect it with a lock."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Race condition** scenario. Step through it and watch both threads load 0 from the counter cell in user memory, and the final value end at 1."
        ]
      }
    ],
    "summary": [
      "A race condition is when the result depends on how threads interleave; counter++ can lose updates."
    ]
  },
  {
    "topicId": "m06-critical-section",
    "intro": "A critical section is the part of a program that uses shared data. The critical-section problem is to design a protocol so that threads take turns in their critical sections safely.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a single shared bathroom with a lock on the door. Using the bathroom is the critical section. Locking the door on the way in is the entry section, unlocking it on the way out is the exit section, and the rest of the day is the remainder section."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each thread’s code is split into four parts: the **entry section** (ask permission), the **critical section** (use the shared data), the **exit section** (give permission back) and the **remainder section** (everything else). A correct solution must satisfy three requirements: mutual exclusion, progress and bounded waiting."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Two threads each increment a shared counter.",
          "**Entry:** A calls acquire(m) and gets the lock.",
          "**Critical section:** A loads, adds and stores the counter. B calls acquire(m) and must wait.",
          "**Exit:** A calls release(m). B now enters its critical section. counter ends at 2, as expected."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, entry and exit are usually pthread_mutex_lock and pthread_mutex_unlock; inside the kernel, spin_lock and spin_unlock. On **Windows**, EnterCriticalSection and LeaveCriticalSection, or AcquireSRWLockExclusive and ReleaseSRWLockExclusive. The Windows API even calls its lock object a “critical section”."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Race condition** scenario, where the critical section is unprotected. Then open **Mutex lock** and watch the yellow fence: it never holds more than one thread."
        ]
      }
    ],
    "summary": [
      "The critical section uses shared data; entry and exit sections make threads take turns."
    ]
  },
  {
    "topicId": "m06-mutual-exclusion",
    "intro": "Mutual exclusion is the first requirement of a critical-section solution: at most one thread may be in its critical section at any time.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a single-person changing room in a shop. If one person is inside, nobody else may enter until they come out."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "A protocol has mutual exclusion if there is no possible interleaving in which two threads are inside at once. To check a protocol, you look for a schedule that lets both pass the entry section; if one exists, mutual exclusion is broken.",
          "Locks, semaphores and Peterson’s algorithm all provide mutual exclusion; plain shared variables without atomic instructions usually do not."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A and B both want the critical section, protected by mutex m.",
          "**A** acquires m and enters.",
          "**B** tries to acquire m. It is held by A, so B is blocked.",
          "**A** leaves and releases m; only then does B get m and enter. They are never inside together."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Every lock in **Linux** (futex-based mutexes, kernel spinlocks) and **Windows** (critical sections, SRW locks, kernel mutex objects) exists to give mutual exclusion. The hardware provides atomic instructions such as LOCK CMPXCHG that make this possible."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Mutex lock** scenario. Watch B’s record move to the mutex’s wait queue in kernel memory when A holds the lock, and come back when A releases it."
        ]
      }
    ],
    "summary": [
      "Mutual exclusion: never more than one thread inside the critical section."
    ]
  },
  {
    "topicId": "m06-progress",
    "intro": "Progress is the second requirement: if no thread is in the critical section and some want to enter, one of them must be allowed in soon. The decision cannot be postponed forever, and threads that are not trying to enter cannot block the others.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a door with a rule “take turns strictly: first Ali, then Sara, then Ali”. If Sara does not want to go in at all, Ali can never go in a second time, although the room is empty. That rule breaks progress."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Progress fails in protocols like strict alternation, where a shared turn variable forces the threads to alternate: if one thread stops wanting to enter, the other is stuck waiting for its turn forever.",
          "Peterson’s solution fixes this with flags: a thread only defers to the other if the other actually wants to enter."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "In Peterson’s solution, A sets flag[A] = true and turn = B; B sets flag[B] = true and turn = A.",
          "**Decision:** turn was last set to A, so A enters, while B spins.",
          "**A leaves** and sets flag[A] = false.",
          "**B** sees flag[A] = false and enters at once. If B had not wanted to enter, A could have entered again immediately, because flag[B] would be false."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Real locks in **Linux** and **Windows** always satisfy progress: a free lock is given to a thread that asks for it. Progress problems appear in hand-written protocols, which is one reason to use the system’s locks."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Peterson’s solution** scenario. Watch flag[A], flag[B] and turn change in user memory, B spin while A is inside, and the critical-section fence never hold two threads."
        ]
      }
    ],
    "summary": [
      "Progress: if the critical section is free and someone wants it, someone must get in."
    ]
  },
  {
    "topicId": "m06-bounded-waiting",
    "intro": "Bounded waiting is the third requirement: after a thread asks to enter, there is a limit on how many times other threads can enter before it. No thread waits forever while others keep going in.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a queue at a ticket counter with no rules: people keep pushing in front of one shy person, who never gets served. A numbered ticket system bounds the wait."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "A protocol has bounded waiting if a waiting thread is guaranteed its turn after at most a fixed number of entries by others. A simple test-and-set spinlock does not guarantee it: the lock goes to whichever thread’s test-and-set happens to run first. Peterson’s solution does: after the other thread leaves, it cannot enter again before the waiting thread, because it sets turn in favour of the waiter."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "In Peterson’s solution, B is waiting while A is inside.",
          "**A leaves** and sets flag[A] = false.",
          "**If A wants to enter again,** it sets flag[A] = true and turn = B.",
          "**B** now sees turn = B and enters first. So B waits for at most one entry by A."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** kernel spinlocks are ticket or queued spinlocks (qspinlock), which serve waiters in order and so give bounded waiting. **Windows** queued spinlocks do the same, and its mutex wait lists are mostly first-in, first-out."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Peterson’s solution** scenario. Watch flag[A], flag[B] and turn change in user memory, B spin while A is inside, and the critical-section fence never hold two threads."
        ]
      }
    ],
    "summary": [
      "Bounded waiting: a limit on how often others can enter before a waiting thread does."
    ]
  },
  {
    "topicId": "m06-peterson",
    "intro": "Peterson’s solution is a classic software solution to the critical-section problem for two threads. It uses two shared variables: flag[2], meaning “I want to enter”, and turn, meaning “whose turn it is to wait”.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of two polite people at a narrow door. Each says “I would like to go through” (flag), and then “but after you” (turn). Whoever said “after you” last waits; the other goes through."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "To enter, thread i sets flag[i] = true, then turn = j (the other thread), then waits while flag[j] && turn == j. To leave, it sets flag[i] = false. It satisfies mutual exclusion, progress and bounded waiting.",
          "But on modern CPUs it can fail: the CPU and compiler may reorder the writes and reads of different variables, so both threads can see the other’s flag as false. A memory barrier between the writes and the check fixes this."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A and B both want to enter.",
          "**A** sets flag[A] = true. **B** sets flag[B] = true.",
          "**A** sets turn = B. **B** sets turn = A. The last write wins: turn = A.",
          "**A** checks “flag[B] && turn == B”: false, so A enters. **B** checks “flag[A] && turn == A”: true, so B spins.",
          "**A leaves** and sets flag[A] = false. B’s check becomes false, and B enters."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Peterson’s solution is not used in **Linux** or **Windows**, because of memory reordering and because it only works for two threads. Real locks use atomic hardware instructions instead. It is still valuable for understanding the three requirements."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Peterson’s solution** scenario. Watch flag[A], flag[B] and turn change in user memory, B spin while A is inside, and the critical-section fence never hold two threads."
        ]
      }
    ],
    "summary": [
      "Peterson: set my flag, give the turn away, and wait while the other wants in and has the turn."
    ]
  },
  {
    "topicId": "m06-mutex",
    "intro": "A mutex (mutual-exclusion lock) is a lock that one thread acquires before its critical section and releases after it. If the mutex is held, other threads trying to acquire it sleep until it is released.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of the key to a shared office bathroom hanging at reception. You take the key, use the room, and return the key. If the key is gone, you sit down and wait until someone brings it back."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "acquire() checks whether the lock is free. If it is, the thread takes it and continues. If not, the thread is put in the lock’s wait queue in the kernel and sleeps, so it uses no CPU. release() gives the lock to the next waiting thread (or marks it free) and wakes that thread.",
          "Only the thread that acquired a mutex may release it: a mutex has an owner."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A and B both increment the counter, protected by mutex m.",
          "**A** acquires m and enters, then loads 0.",
          "**B** calls acquire(m). The owner is A, so B blocks and sleeps in m’s wait queue.",
          "**A** adds 1, stores 1 and releases m. The lock is handed to B, which wakes up.",
          "**B** loads 1, adds 1 and stores 2. The counter is correct: 2."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, a pthread mutex is built on a futex: if the lock is free, it is taken with one atomic instruction in user space; only if it is busy does the thread call futex(FUTEX_WAIT) and sleep in the kernel. On **Windows**, CRITICAL_SECTION and SRW locks also spin briefly in user space and then wait in the kernel."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Mutex lock** scenario. Watch B’s record move to the mutex’s wait queue in kernel memory when A holds the lock, and come back when A releases it."
        ]
      }
    ],
    "summary": [
      "A mutex lets one thread at a time into the critical section; others sleep in its wait queue."
    ]
  },
  {
    "topicId": "m06-spinlocks",
    "intro": "A spinlock is a lock where a waiting thread does not sleep; it loops (spins), checking the lock again and again until it becomes free.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of waiting for a lift by pressing the button again and again and staring at the doors, instead of sitting down. If the lift comes in a second, staring is fine. If it takes five minutes, you have wasted your time."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "A spinlock is usually built from an atomic instruction such as test-and-set: set the lock to 1 and read its old value at once; if the old value was 1, someone else holds it, so try again. Spinning wastes CPU time, but it avoids the cost of sleeping and waking up, which needs the kernel and a context switch.",
          "Spinlocks are good when critical sections are very short and threads run on different cores. On a single core, spinning is pointless: the holder cannot run while the waiter spins."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A and B use a test-and-set spinlock.",
          "**A** runs test-and-set: the old value is 0, so A has the lock.",
          "**B** runs test-and-set: the old value is 1, so B spins. It tries four times while A works.",
          "**A** releases the lock (sets it to 0). **B**’s next test-and-set reads 0 and B gets the lock."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "The **Linux** kernel uses spinlocks (spin_lock) for short critical sections, especially in interrupt handlers, which cannot sleep; they are queued spinlocks, so waiters are served in order. **Windows** kernel code uses spin locks at raised IRQL (KeAcquireSpinLock). User-space locks on both spin briefly and then sleep."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Spinlock (test-and-set)** scenario. Watch the orange ring around B while it spins, and each test-and-set travel to the lock word."
        ]
      }
    ],
    "summary": [
      "A spinlock busy-waits instead of sleeping; good for very short critical sections on multicore CPUs."
    ]
  },
  {
    "topicId": "m06-semaphores",
    "intro": "A semaphore is an integer variable with two atomic operations: wait() (also called P) and signal() (also called V). wait() takes one unit and blocks if none is left; signal() gives one back and wakes a waiting thread.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a car park with a sign showing free spaces. Each car entering lowers the number by one. If it shows zero, cars wait at the gate. Each car leaving raises the number and lets a waiting car in."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "In the textbook version, wait() decreases the value; if the value becomes negative, the thread blocks in the semaphore’s queue. signal() increases the value; if it is still zero or negative, a waiting thread is woken. When the value is negative, its size tells how many threads are waiting."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A semaphore printers = 2; threads A, B and C each print once.",
          "**A** wait(): 2 → 1. **B** wait(): 1 → 0. Both print.",
          "**C** wait(): 0 → −1. C blocks: one thread is waiting.",
          "**A** signal(): −1 → 0. A thread is waiting, so C is woken and prints.",
          "**B** and **C** signal(): the value returns to 2."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, POSIX semaphores are sem_wait and sem_post (built on futexes); the kernel has its own struct semaphore. On **Windows**, CreateSemaphore makes a semaphore object, WaitForSingleObject takes a unit, and ReleaseSemaphore gives units back."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Counting semaphore** scenario: three threads share two printers. Watch the counter go 2, 1, 0, −1 and C wait in the semaphore’s queue until A signals."
        ]
      }
    ],
    "summary": [
      "A semaphore counts units: wait() takes one or blocks, signal() returns one and wakes a waiter."
    ]
  },
  {
    "topicId": "m06-binary-semaphores",
    "intro": "A binary semaphore is a semaphore whose value is only 0 or 1. It works like a lock, but unlike a mutex it has no owner: any thread may signal it.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a single key for a room kept in a box. A mutex is a key that only the person who took it may return. A binary semaphore is a key that anyone can put back in the box, even someone who never took it."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "wait() takes the single unit or blocks; signal() puts it back. Because there is no owner, binary semaphores are also used for signalling: one thread waits on a semaphore starting at 0, and another thread signals it when an event has happened.",
          "Mutexes are better for mutual exclusion, because the owner rule catches mistakes and allows features such as priority inheritance."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A semaphore lock starts at 1 and protects a counter.",
          "**A** wait(): 1 → 0. A enters.",
          "**B** wait(): 0 → −1. B blocks.",
          "**A** signal(): −1 → 0, and B wakes and enters. The same thing a mutex does, but any thread could have called signal()."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** both recommend mutexes for locking and semaphores for counting or signalling. Linux kernel mutexes check ownership (and lockdep complains if another task unlocks); Windows kernel mutex objects have an owner, while semaphore objects do not."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Binary semaphore** scenario: the same counter as the mutex scenario, guarded by a semaphore that starts at 1. Watch its value go 1, 0, −1 as B blocks, and compare with **Mutex lock**, where the lock word shows its owner."
        ]
      }
    ],
    "summary": [
      "A binary semaphore is 0 or 1 like a lock, but has no owner."
    ]
  },
  {
    "topicId": "m06-counting-semaphores",
    "intro": "A counting semaphore can have any non-negative starting value. It controls access to a pool of identical resources, such as N printers, N database connections or N buffer slots.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a bicycle-hire stand with 10 bikes. Each rider takes one; when none are left, riders wait. Each returned bike lets one waiting rider go."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Initialise the semaphore to the number of resources. Each thread calls wait() before using one and signal() after. In the producer-consumer problem, two counting semaphores are used: empty counts free slots and full counts filled slots."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A buffer has 2 slots: empty = 2, full = 0. The consumer starts first.",
          "**Consumer** wait(full): 0 → −1. It blocks, because nothing has been produced.",
          "**Producer** wait(empty): 2 → 1, puts x1, signal(full) wakes the consumer.",
          "**Producer** puts x2, then wait(empty) goes 0 → −1: the buffer is full, so the producer blocks until the consumer takes an item and signals empty."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Connection pools, thread pools and the Linux kernel’s limits on concurrent requests often use counting semaphores. On **Windows**, CreateSemaphore takes a maximum count; on **Linux**, sem_init sets the starting value."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Producer-consumer** scenario. Watch the empty and full counters and the two buffer slots in user memory."
        ]
      }
    ],
    "summary": [
      "A counting semaphore starts at N and lets at most N threads use the resource pool at once."
    ]
  },
  {
    "topicId": "m06-monitors",
    "intro": "A monitor is a programming-language construct that bundles shared data with the procedures that use it. Only one thread at a time can be active inside the monitor, so mutual exclusion is automatic.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a small shop with one shopkeeper and one door. Only one customer is let in at a time; the rest wait at the door (the entry queue). Inside, a customer who must wait for a delivery steps into a back room (a condition variable) so the next customer can come in."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The compiler or runtime adds a lock around every monitor procedure. A thread that calls a procedure while another is inside waits in the entry queue. Inside, condition variables let a thread wait for some condition to become true without holding the monitor.",
          "Programmers no longer need to remember to lock and unlock, which removes a whole class of mistakes."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A waiter thread and a signaler share data protected by a monitor (mutex m) with condition c.",
          "**Waiter** enters (acquires m) and finds that the data is not ready, so it calls wait(c). This releases m and sleeps.",
          "**Signaler** enters, sets ready = 1 and calls signal(c).",
          "**Signaler** leaves (releases m). The waiter gets m again, continues and uses the data."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Java’s synchronized methods with wait() and notify() and C#’s lock with Monitor.Wait and Monitor.Pulse are monitors. In C on **Linux** you build the same thing with a pthread mutex and condition variables; on **Windows**, with an SRW lock and CONDITION_VARIABLE."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Condition variable (monitor)** scenario. Watch the waiter’s record move to the condition’s wait queue and the mutex pass between the threads."
        ]
      }
    ],
    "summary": [
      "A monitor bundles data and procedures with automatic mutual exclusion and condition variables."
    ]
  },
  {
    "topicId": "m06-condition-variables",
    "intro": "A condition variable lets a thread wait inside a critical section until some condition becomes true. wait() releases the lock and sleeps in one atomic step; signal() wakes one waiting thread.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of waiting for a table at a restaurant. You give your name (wait) and leave the entrance free for others. When a table is ready, the host calls your name (signal), and you come back to the entrance to be seated."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "wait(c, m) must be called with the mutex m held. It atomically releases m and puts the thread in c’s wait queue. When woken, the thread must re-acquire m before wait() returns. signal(c) wakes one waiter; broadcast wakes all.",
          "With **Mesa** semantics (used by real systems), the signaler keeps running and the woken thread runs later, so the condition may have changed again: always wait in a loop, while (!ready) wait(c, m). With **Hoare** semantics, the woken thread runs immediately."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Waiter and Signaler share ready = 0, mutex m and condition c.",
          "**Waiter** acquires m, sees ready = 0, and calls wait(c, m): m is released and the waiter sleeps.",
          "**Signaler** acquires m, sets ready = 1, and calls signal(c). The waiter is woken but must wait for m.",
          "**Signaler** releases m, which is handed to the waiter. The waiter returns from wait() holding m, uses the data and releases m."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, pthread_cond_wait, pthread_cond_signal and pthread_cond_broadcast (built on futexes); spurious wake-ups are allowed, which is another reason for the loop. On **Windows**, SleepConditionVariableSRW and WakeConditionVariable. Both use Mesa semantics."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Condition variable (monitor)** scenario. Watch the waiter leave the mutex while it sleeps in the condition’s queue."
        ]
      }
    ],
    "summary": [
      "A condition variable lets a thread sleep until a condition holds, releasing the lock while it waits."
    ]
  },
  {
    "topicId": "m06-atomic-operations",
    "intro": "An atomic operation is one that happens completely or not at all, with no other thread able to see it half-done. Hardware provides atomic instructions, and languages offer atomic variables built on them.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a vending machine: you put in a coin and get a can in one action. Nobody can grab your coin halfway through and get the can instead."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "counter++ is not atomic: it is load, add, store, and another thread can run in between. An atomic increment does all three as one indivisible step, by locking the cache line while it works. Compare-and-swap (CAS) is the most general atomic instruction: write a new value only if the memory still holds the expected old value."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Two threads use CAS to increment counter = 0.",
          "**A** and **B** both load 0.",
          "**A** CAS(counter, 0 → 1) succeeds: counter = 1.",
          "**B** CAS(counter, 0 → 1) fails, because counter is now 1. B loads 1 and tries CAS(1 → 2), which succeeds. counter = 2, no update lost."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "In C11 and C++, atomic_fetch_add and std::atomic work on both systems. **Linux** has atomic_t and atomic_inc in the kernel and __atomic built-ins in gcc; **Windows** has InterlockedIncrement and InterlockedCompareExchange. On x86 all use instructions with the LOCK prefix."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Compare-and-swap** scenario. Watch B’s first CAS fail (purple packet), B reload the new value, and the second CAS succeed."
        ]
      }
    ],
    "summary": [
      "Atomic operations cannot be interrupted halfway; atomic increment and CAS fix lost updates."
    ]
  },
  {
    "topicId": "m06-test-and-set",
    "intro": "Test-and-set is an atomic instruction that reads a memory word and sets it to 1 in one step, returning the old value. It is the simplest building block for a lock.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a “busy” sign on a meeting-room door. You look at the sign and flip it to “busy” in one movement. If it already said “busy”, you know someone else is inside; if it said “free”, the room is now yours."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "A spinlock with test-and-set: while (test_and_set(&lock)) do nothing; then the critical section; then lock = 0. If the old value was 0, the thread got the lock; if it was 1, it tries again. Because the read and the write are one atomic step, two threads can never both see 0.",
          "It gives mutual exclusion and progress, but not bounded waiting: a waiting thread can lose the race again and again."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "lock = 0. A and B both try test-and-set.",
          "**A:** reads 0 and writes 1 at once. A has the lock.",
          "**B:** reads 1 (and writes 1 again). It spins, retrying.",
          "**A** leaves and writes lock = 0. **B**’s next test-and-set reads 0 and B enters."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On x86, XCHG with memory is atomic and works as test-and-set; **Windows** exposes it as InterlockedExchange, and gcc on **Linux** as __atomic_test_and_set. The Linux kernel’s simplest lock (test-and-set spinlock) was replaced by ticket and queued spinlocks to give fairness."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Spinlock (test-and-set)** scenario. Watch each test-and-set travel to the lock word in user memory, and B spin until A releases it."
        ]
      }
    ],
    "summary": [
      "Test-and-set reads and sets a word in one atomic step; looping on it makes a spinlock."
    ]
  },
  {
    "topicId": "m06-compare-and-swap",
    "intro": "Compare-and-swap (CAS) is an atomic instruction that writes a new value to memory only if the memory still holds an expected value. It returns whether it succeeded. It is the basis of lock-free algorithms.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of editing a shared document online that says “version 7”. You save your change only if it is still version 7. If someone else saved version 8 in the meantime, your save is refused, so you reload and try again."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "CAS(addr, expected, new): if *addr == expected, set *addr = new and succeed; otherwise fail and tell the caller the current value. To increment safely: read the value, compute value + 1, and CAS; if it fails, read again and retry. No thread ever blocks; at least one always succeeds, so the program keeps making progress."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "counter = 0. A and B both want to add 1.",
          "**A** reads 0. **B** reads 0.",
          "**A:** CAS(counter, 0, 1) succeeds. counter = 1.",
          "**B:** CAS(counter, 0, 1) fails: the counter is 1, not 0. B retries with the value it saw: CAS(counter, 1, 2) succeeds. counter = 2."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "x86 has LOCK CMPXCHG; ARM has LDXR/STXR pairs or CAS. **Windows** exposes InterlockedCompareExchange; on **Linux**, gcc offers __atomic_compare_exchange_n and the kernel cmpxchg(). Futex-based mutexes on Linux take a free lock with a single CAS in user space, without entering the kernel."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Compare-and-swap** scenario. Watch B’s first CAS fail and retry, and the counter end at 2."
        ]
      }
    ],
    "summary": [
      "CAS writes only if memory still holds the expected value; retrying on failure gives lock-free updates."
    ]
  },
  {
    "topicId": "m06-producer-consumer",
    "intro": "In the producer-consumer (bounded-buffer) problem, producers put items into a buffer with a fixed number of slots and consumers take them out. Producers must wait when the buffer is full, and consumers when it is empty.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a bakery with a shelf for 2 trays. The baker cannot put a third tray on a full shelf, and a customer cannot take bread from an empty shelf. Each waits for the other."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The classic solution uses three semaphores: empty (free slots, starts at N), full (filled slots, starts at 0) and a mutex for the buffer itself. Producer: wait(empty); lock; put; unlock; signal(full). Consumer: wait(full); lock; get; unlock; signal(empty). The order matters: taking the mutex before wait(empty) could cause a deadlock."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The buffer has 2 slots: empty = 2, full = 0. The consumer runs first.",
          "**Consumer** wait(full): 0 → −1, it blocks: nothing to eat.",
          "**Producer** puts x1 (empty 1) and signals full, waking the consumer. It puts x2 (empty 0).",
          "**Producer** wait(empty): 0 → −1. The buffer is full, so it blocks.",
          "**Consumer** takes x1 and signals empty, waking the producer, which puts x3. In the end the consumer gets x1, x2 and x3 in order."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Pipes are bounded buffers managed by the kernel: on **Linux** a pipe holds 64 KiB by default, a writer blocks when it is full and a reader blocks when it is empty. **Windows** pipes and I/O completion ports behave the same way. Logging systems, network stacks and video players all use producer-consumer queues."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Producer-consumer** scenario. Watch items appear and disappear in the buffer slots and each thread sleep in the empty or full queue."
        ]
      }
    ],
    "summary": [
      "Producer-consumer: semaphores empty and full count slots, and a mutex protects the buffer."
    ]
  },
  {
    "topicId": "m06-readers-writers",
    "intro": "In the readers-writers problem, many threads read shared data and some threads change it. Any number of readers may read at the same time, but a writer must have the data alone. A reader-writer lock solves it.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a notice board in a hallway. Many people can read it at the same time. But when someone is pinning up a new notice, nobody should read half of it, and no second person should pin over it."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "A reader-writer lock has two modes. In read mode, it is shared: many readers hold it together. In write mode, it is exclusive: one writer and no readers. A reader waits only if a writer holds the lock; a writer waits if anyone holds it.",
          "With **reader preference**, a new reader may enter while a writer is waiting, as long as other readers are inside. Readers never wait for writers, but a steady stream of readers can starve the writer. With **writer preference**, new readers wait once a writer is waiting, which can starve readers instead."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "R1 and R2 read data; W writes it. The lock prefers readers.",
          "**R1** takes the lock for reading.",
          "**W** asks for it for writing. R1 holds it, so W sleeps in the lock’s wait queue.",
          "**R2** arrives later and asks to read. No writer holds the lock, so R2 joins R1: two readers share it, and W keeps waiting.",
          "**R1 and R2** read data = 0 and leave. Only when the last reader leaves is the lock handed to W, which writes data = 1."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, pthread_rwlock_rdlock, pthread_rwlock_wrlock and pthread_rwlock_unlock; glibc prefers readers by default, and a writer-preferring kind can be chosen. Inside the kernel, rw_semaphore and seqlocks are used, and RCU lets readers run with no lock at all. On **Windows**, slim reader-writer locks: AcquireSRWLockShared and AcquireSRWLockExclusive."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Readers–writers lock** scenario. Watch the lock word in user memory show “R: R1 R2” while W waits in the lock’s queue, and change to “W: W” when the writer gets it."
        ]
      }
    ],
    "summary": [
      "A reader-writer lock lets many readers share data or one writer use it alone; reader preference can starve writers."
    ]
  },
  {
    "topicId": "m06-dining-philosophers",
    "intro": "In the dining philosophers problem, philosophers sit round a table with one fork between each pair. To eat, a philosopher needs both neighbouring forks. The naive solution, take the left fork, then the right, can deadlock.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of friends round a table with one chopstick between each pair. If everyone picks up the chopstick on their left at the same moment, everyone holds one and waits forever for the other."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each fork is a mutex. If every philosopher takes the left fork first, a circle of waiting can form: all four deadlock conditions hold. Fixes break one condition: number the forks and always take the lower number first (breaks circular wait), let at most N−1 philosophers sit at once, or pick up both forks only if both are free (breaks hold and wait)."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Three philosophers P0, P1, P2 and forks fork0, fork1, fork2.",
          "**Each takes the left fork:** P0 takes fork0, P1 takes fork1, P2 takes fork2.",
          "**Each wants the right fork:** P0 waits for fork1 (P1 has it), P1 waits for fork2 (P2 has it), P2 waits for fork0 (P0 has it).",
          "**Deadlock:** every philosopher is blocked, and the cycle P0 → P1 → P2 → P0 never breaks. If P2 took fork0 first instead (lower number first), no cycle could form."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "The problem models any program that takes several locks. The **Linux** kernel avoids it with a documented lock order checked by lockdep; **Windows** code uses lock hierarchies, and Driver Verifier detects lock-order violations."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Dining philosophers (deadlock)** scenario. Watch the three forks in user memory get owners, and all three records end in the fork wait queues."
        ]
      }
    ],
    "summary": [
      "Taking the left fork then the right can deadlock; a global fork order prevents it."
    ]
  },
  {
    "topicId": "m06-sleeping-barber",
    "intro": "In the sleeping barber problem, a barber shop has one barber, one barber chair and a few waiting chairs. The barber sleeps when nobody is there; a customer wakes him, waits in a free chair, or leaves if every chair is taken.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a small shop with one barber and one waiting chair. When the shop is empty, the barber naps. A customer who comes in wakes him up. If he is busy, the customer sits in the waiting chair; if that chair is also taken, the customer goes home."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The classic solution uses two semaphores and a mutex. **customers** counts waiting customers; the barber waits on it, so he sleeps when it is 0. **barber** says the barber is ready; a customer waits on it until called. A mutex protects the counter **waiting**. A customer locks the mutex and checks waiting: if a chair is free, waiting++, signal(customers), unlock, wait(barber); otherwise unlock and leave. The barber: wait(customers), lock, waiting−−, signal(barber), unlock, cut hair."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "One waiting chair; customers C1, C2 and C3.",
          "**Barber** calls wait(customers): 0 → −1, so he sleeps.",
          "**C1** arrives: waiting 0 < 1, so waiting = 1 and signal(customers) wakes the barber. C1 waits on barber.",
          "**Barber** sets waiting = 0, signals barber (C1 sits down) and cuts C1’s hair.",
          "**C2** arrives: the chair is free, so waiting = 1. **C3** arrives: waiting == 1, the chair is taken, so C3 leaves. Later the barber takes C2."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "The pattern is everywhere: a server thread that sleeps until requests arrive, with a bounded queue that rejects work when it is full. On **Linux** and **Windows**, network servers drop new connections when the listen backlog is full, and thread pools reject tasks when their queue is full, exactly like customer C3."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Sleeping barber** scenario. Watch the barber sleep in the customers queue, the waiting counter in user memory, and C3 take the “leave” branch."
        ]
      }
    ],
    "summary": [
      "The barber sleeps on a semaphore until customers come; a full waiting room turns customers away."
    ]
  },
  {
    "topicId": "m06-memory-barriers",
    "intro": "A memory barrier (or fence) is an instruction that stops the CPU from reordering memory operations across it. Modern CPUs reorder some loads and stores for speed, which can break synchronization code that assumes program order.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of posting a letter and then phoning a friend to say “check your mailbox”. The phone call arrives at once, but the letter takes time, so the friend finds nothing. A barrier is like waiting until the post office confirms delivery before you phone."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "On x86, each core puts its stores into a private **store buffer** and continues without waiting. The store reaches the L1 cache, and becomes visible to other cores, a little later. A later load of a different address can therefore run before the earlier store is visible: to the other cores, the store and the load look swapped.",
          "MFENCE (or any LOCK-prefixed instruction) makes the core wait until its store buffer is empty before any later load runs. ARM CPUs reorder even more and use DMB. Locks and atomic operations include the right barriers, which is why correct code uses them instead of plain variables."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Core 0 runs x = 1, then reads y. Core 1 runs y = 1, then reads x. Both start at 0.",
          "**Stores:** x = 1 waits in core 0’s store buffer; y = 1 waits in core 1’s store buffer.",
          "**Loads:** core 0 reads y from memory: 0. Core 1 reads x: 0. Both read 0, which no interleaving of the four instructions in program order allows.",
          "**With MFENCE** after each store, the buffers are emptied into the L1 first. Then core 0 reads y = 1 (flushed from core 1’s cache) and core 1 reads x = 1."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "This is why Peterson’s solution fails on real CPUs without a fence. **Linux** provides smp_mb(), smp_wmb() and smp_rmb() in the kernel and C11 atomic_thread_fence in user space; **Windows** provides MemoryBarrier() and _mm_mfence. pthread mutexes and Windows locks already contain the needed barriers."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Store buffering reorders memory** scenario in the CPU Architecture lab. Watch the yellow store buffers hold x = 1 and y = 1 while both loads read 0; then open **Memory barrier (MFENCE)**."
        ]
      }
    ],
    "summary": [
      "Store buffers let stores become visible late; a memory barrier forces them out before later loads."
    ]
  },
]);
