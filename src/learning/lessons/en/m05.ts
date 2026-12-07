import { collect } from './build';
import type { Lesson } from '../lesson.types';

/** Module 5, Threads. Simple English; every topic says what its lab shows. */
export const m05 = collect(<Lesson[]>[
  {
    "topicId": "m05-process-vs-thread",
    "intro": "A thread is one path of execution inside a process. A process can have many threads. They share the process’s code, data, heap and open files, but each thread has its own registers, program counter (PC) and stack.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a restaurant kitchen. The kitchen (the process) has one set of ovens, fridges and recipes. Several cooks (threads) work in it at the same time. They share everything in the kitchen, but each cook has their own hands, their own place in the recipe and their own cutting board.",
          "Adding a cook is much cheaper than building a second kitchen."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When a process starts, it has one thread. It can create more. All threads see the same memory: if one thread changes a global variable, the others see the new value. Each thread has its own thread control block (TCB) holding its saved registers, PC, stack pointer and state, so the kernel can stop and resume each thread separately.",
          "Creating a thread is much cheaper than creating a process, because no new address space is needed, and switching between threads of the same process does not change the page tables."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A process has three threads, T1, T2 and T3, running on two cores.",
          "**Shared:** all three read and write the same global variables and the same open files.",
          "**Separate:** T1 is at a different instruction (PC) than T3, and each has its own stack for its function calls.",
          "**Independent:** when T2 waits for the disk, only T2 is blocked; T1 and T3 keep running."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, a thread is a task created with clone() that shares the memory of its parent; ps -eLf lists every thread, and /proc/<pid>/task has one folder per thread. On **Windows**, every process contains threads; Task Manager’s Details tab can show a Threads column, and Process Explorer lists each thread."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **One-to-one (Linux, Windows)** scenario: three threads of one process on two cores. Watch T2 wait for the disk while T1 and T3 keep both cores busy, and read each thread’s state, PC and core in the thread control block table."
        ]
      }
    ],
    "summary": [
      "Threads of one process share code, data and files; each has its own registers, PC and stack."
    ]
  },
  {
    "topicId": "m05-thread-lifecycle",
    "intro": "A thread passes through states during its life: new (just created), ready (waiting for a core), running (on a core), blocked (waiting for something, such as I/O or another thread) and terminated (finished).",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a customer at a bank. They walk in (new), wait in the queue (ready), are served at a counter (running), may step aside to fill in a form (blocked), go back to the queue, and finally leave (terminated).",
          "The scheduler moves threads between these states, just like the bank moves customers."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "A created thread becomes ready. The scheduler picks a ready thread and runs it on a core. It leaves the core when its time slice ends (back to ready), when it waits for something (blocked), or when it finishes (terminated). A blocked thread becomes ready again when the event it waits for happens, such as the disk finishing or another thread exiting."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "In the lab, main creates two workers and then waits for them.",
          "**Tick 0:** main runs, then calls join on W1. W1 has not finished, so main becomes blocked.",
          "**Tick 1:** W1 and W2 are created and run on the two cores.",
          "**Tick 3:** W1 finishes (terminated). main becomes ready, runs at tick 4, and calls join on W2: blocked again.",
          "**Tick 5:** W2 finishes. main runs at tick 6 and terminates. The whole program took 7 ticks."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, a thread is R (running or ready), S or D (sleeping, interruptible or not) or Z; ps -eLo tid,stat shows each thread’s state. On **Windows**, thread states include Initialized, Ready, Standby, Running, Waiting and Terminated; Process Explorer shows them for each thread."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Create and join** scenario. Follow main’s state in the thread table as it moves between running and blocked."
        ]
      }
    ],
    "summary": [
      "Threads move between new, ready, running, blocked and terminated, driven by the scheduler and by events."
    ]
  },
  {
    "topicId": "m05-user-level-threads",
    "intro": "User-level threads are managed by a library inside the process, without the kernel knowing about them. The kernel sees only one thread for the whole process.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a band that has only one microphone. The band leader decides who sings next and passes the microphone around very quickly. The audience (the kernel) only ever sees one singer at the microphone.",
          "Passing the microphone is fast, but if the singer holding it stops to tie a shoe, nobody can sing."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The thread library keeps its own thread table and switches between threads with ordinary function calls, without entering the kernel. That makes creating and switching threads very fast.",
          "But there are two big problems. If one thread makes a blocking system call, such as reading a file, the kernel blocks the only kernel thread, so every thread in the process stops. And because the kernel sees one thread, the process can use only one core."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Three user threads run on a 2-core machine; T2 reads from the disk for 4 ticks.",
          "**One core:** only core 0 is ever used; core 1 stays idle the whole time.",
          "**Blocking:** while T2 waits for the disk, the whole process waits, even though T3 is ready.",
          "**Result:** the work takes 18 ticks, compared with 8 ticks when each thread has its own kernel thread."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Early Java “green threads” and old Unix thread libraries were user-level. Today **Linux** and **Windows** threads are kernel-level, but user-level ideas live on: Windows had fibers (scheduled by the program itself), and languages such as Go run many goroutines over a few kernel threads."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Many-to-one** scenario. Watch core 1 stay idle and the whole process stop while T2 waits for the disk."
        ]
      }
    ],
    "summary": [
      "User-level threads are fast to switch, but one blocking call stops them all and they cannot use several cores."
    ]
  },
  {
    "topicId": "m05-kernel-level-threads",
    "intro": "Kernel-level threads are known to and scheduled by the kernel. Each one can run on any core, and if one blocks, the kernel simply runs another.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a company where every worker has their own desk and the manager can assign each one to any task. If one worker waits for a delivery, the others keep working.",
          "Kernel threads are workers the manager (the kernel) knows by name."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The kernel keeps a control block for every thread and schedules threads, not processes. Threads of the same process can run on different cores at the same moment. When one makes a blocking system call, only that thread waits.",
          "The cost is that creating, ending and switching threads needs the kernel, which is slower than a library call."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The same three threads run on two cores, now as kernel threads.",
          "**Two cores:** T1 and T2 start at once, one on each core.",
          "**Blocking:** at tick 1 T2 waits for the disk; the kernel puts T3 on the free core.",
          "**Result:** everything finishes after 8 ticks, instead of 18 with user-level threads."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Both **Linux** and **Windows** use kernel-level threads. On Linux each thread is a task_struct scheduled by EEVDF (CFS before 6.6); on Windows each is an ETHREAD/KTHREAD scheduled by priority."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **One-to-one (Linux, Windows)** scenario: three threads of one process on two cores. Watch T2 wait for the disk while T1 and T3 keep both cores busy, and read each thread’s state, PC and core in the thread control block table."
        ]
      }
    ],
    "summary": [
      "The kernel schedules every kernel thread, so threads use all cores and one blocked thread does not stop the rest."
    ]
  },
  {
    "topicId": "m05-many-to-one",
    "intro": "In the many-to-one model, many user threads are mapped onto one kernel thread. The thread library switches between them, and the kernel sees only one thread.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of several passengers sharing one taxi. They can take turns deciding where to go, but only one route can be driven at a time, and if the taxi stops at a red light, every passenger waits."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The library picks which user thread runs on the single kernel thread. Switching is fast because it stays in user space. But only one user thread can run at any moment, so extra cores are useless, and a blocking system call by any thread blocks the kernel thread and therefore all of them."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "T1, T2 and T3 share one kernel thread on a 2-core CPU.",
          "**Ticks 0 to 5:** T1 runs on core 0. Core 1 is idle.",
          "**Tick 7:** T2 starts a disk read. The kernel thread blocks, so for 4 ticks nothing runs, although T3 is ready.",
          "**Ticks 13 to 17:** T3 finally runs. Total: 18 ticks."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Neither **Linux** nor **Windows** uses this model for normal threads today. It was used by early green-thread libraries (such as GNU Portable Threads and early Java on Solaris)."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Many-to-one** scenario. Watch all three threads wait during T2’s disk read, and core 1 stay empty."
        ]
      }
    ],
    "summary": [
      "Many-to-one: fast switching, but only one core is used and one blocking call stops every thread."
    ]
  },
  {
    "topicId": "m05-one-to-one",
    "intro": "In the one-to-one model, every user thread has its own kernel thread. This is the model used by Linux and Windows.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of every passenger having their own taxi. It costs more taxis, but nobody waits for anybody else, and many trips happen at the same time."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Creating a user thread creates a kernel thread with it. The kernel schedules each one independently, on any core. A blocking call only blocks its own thread. The cost is one kernel thread per user thread, so creating very many threads uses a lot of kernel memory."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "T1, T2 and T3 each have their own kernel thread on a 2-core CPU.",
          "**Tick 0:** T1 runs on core 0 and T2 on core 1.",
          "**Tick 1:** T2 starts a disk read and blocks. The kernel runs T3 on core 1.",
          "**Tick 5:** T2’s read is done; it gets a core again. All three are finished after 8 ticks, using both cores."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, the NPTL library makes every pthread a kernel task (one-to-one). On **Windows**, every thread created with CreateThread is a kernel thread. Both cap threads only by memory: each needs a kernel stack and a user stack (8 MiB reserved by default on Linux, 1 MiB on Windows)."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **One-to-one (Linux, Windows)** scenario: three threads of one process on two cores. Watch T2 wait for the disk while T1 and T3 keep both cores busy, and read each thread’s state, PC and core in the thread control block table."
        ]
      }
    ],
    "summary": [
      "One-to-one: every thread is a kernel thread, so threads use all cores and block independently."
    ]
  },
  {
    "topicId": "m05-many-to-many",
    "intro": "In the many-to-many model, many user threads are spread over a smaller or equal number of kernel threads. The library decides which user thread runs on which kernel thread. The two-level variant also lets a user thread be bound to its own kernel thread.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a taxi company with 2 taxis and 4 passengers. When a taxi drops one passenger off, it picks up the next waiting one. The passengers share the taxis, and two trips can happen at once."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The program can create many cheap user threads, while the kernel only has to manage a few kernel threads. Several user threads can run in parallel, one per kernel thread. If one blocks, its kernel thread blocks, but the other kernel threads keep running user threads."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Four user threads share 2 kernel threads on 2 cores.",
          "**Tick 0:** T1 runs on kernel thread 0 and T2 on kernel thread 1.",
          "**Tick 1:** T2 waits for the disk, so kernel thread 1 waits too. T1 keeps running on kernel thread 0.",
          "**Tick 4:** T1 has finished; T3 takes kernel thread 0. After T2 finishes at tick 5, T4 takes kernel thread 1. Everything is done after 9 ticks."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Old Solaris and some BSD systems used many-to-many, but **Linux** and **Windows** chose one-to-one because it is simpler and fast enough. The idea is popular again in language runtimes: Go puts many goroutines on a few kernel threads, and Java virtual threads (Java 21) run on a small pool of carrier threads."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Many-to-many** scenario. Watch the KT column in the thread table: T3 and T4 get a kernel thread only when one becomes free."
        ]
      }
    ],
    "summary": [
      "Many-to-many: many user threads share a few kernel threads, so they run in parallel without one kernel thread each."
    ]
  },
  {
    "topicId": "m05-multithreading",
    "intro": "Multithreading means a program uses several threads. It brings four benefits: responsiveness, resource sharing, economy and scalability.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a café with one worker versus three. With one worker, everyone waits while the milk is steamed. With three, one takes orders, one makes coffee and one serves, and nobody stands idle while the milk steams."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "**Responsiveness:** a thread can keep the window responding while another thread waits for the disk or network. **Resource sharing:** threads share memory and files automatically, without extra communication. **Economy:** creating and switching threads is much cheaper than processes. **Scalability:** threads can run on several cores at the same time."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A job has three parts: 6 ticks of work, a part with 2 ticks of work, a 4-tick disk read and 2 more ticks, and 5 more ticks of work.",
          "**One thread:** everything is done one after the other: 6 + 2 + 4 + 2 + 5 = 19 ticks, and the CPU sits idle during the disk read.",
          "**Three threads on two cores:** the parts overlap, and other threads use the CPU during the disk read.",
          "**Result:** everything is done after 8 ticks."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Almost every big program on **Linux** and **Windows** is multithreaded: browsers use threads for each tab’s rendering, network and audio; databases serve each connection with a thread; games run physics, sound and rendering on separate threads."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **One-to-one (Linux, Windows)** scenario: three threads of one process on two cores. Watch T2 wait for the disk while T1 and T3 keep both cores busy, and read each thread’s state, PC and core in the thread control block table."
        ]
      }
    ],
    "summary": [
      "Multithreading keeps programs responsive, shares data cheaply, and uses several cores."
    ]
  },
  {
    "topicId": "m05-thread-pools",
    "intro": "A thread pool is a set of worker threads created in advance. Tasks are put in a queue, and each free worker takes the next task. Threads are reused instead of being created and destroyed for every task.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a taxi rank. A few taxis wait at the rank. Each new passenger takes the next free taxi, and when a taxi finishes its trip it comes back to the rank. Nobody builds a new taxi for every passenger."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When the program starts, it creates a fixed number of workers. Work arrives as tasks in a queue. A free worker removes a task, runs it, and goes back for the next. If all workers are busy, tasks simply wait in the queue. This saves the time of creating threads and limits how many run at once, so a burst of work cannot create thousands of threads."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A pool of 3 workers on 2 cores serves 7 tasks; each task takes 2 ticks.",
          "**Ticks 0 to 3:** W1 and W2 run tasks 1, 2, 3 and 4. W3 is ready but waits for a core.",
          "**Tick 4:** W3 gets a core and takes task 5. The workers keep taking tasks from the queue until it is empty.",
          "**Result:** all 7 tasks are done after 9 ticks, and only 3 threads were ever created instead of 7."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Windows**, every process has a built-in thread pool (QueueUserWorkItem, the TP_WORK API). On **Linux**, the kernel uses workqueues served by kworker threads, and programs use pools in their libraries (Java ExecutorService, .NET ThreadPool, Python’s concurrent.futures)."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Thread pool** scenario. Watch the task queue shrink as each worker takes the next task."
        ]
      }
    ],
    "summary": [
      "A thread pool reuses a few workers to serve a queue of tasks, saving creation time and limiting the number of threads."
    ]
  },
  {
    "topicId": "m05-thread-creation",
    "intro": "A program creates a thread by calling a function such as pthread_create (POSIX), CreateThread (Windows) or Thread.start (Java). It gives the new thread a function to run and, usually, an argument.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a manager giving a new assistant a task card: “Do this job, with these details.” The assistant starts working on the card while the manager continues with their own work."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The call creates a thread control block and a new stack, sets the thread’s PC to the start of the given function, and makes it ready. From then on the new thread and its creator run independently. The creator receives an ID for the new thread, which it can later use to wait for it (join)."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "main creates two workers with pthread_create(&tid, NULL, work, arg).",
          "**Tick 0:** main runs and creates W1 and W2.",
          "**Tick 1:** both workers are ready; each gets its own stack and starts at the work function, one on each core.",
          "**Afterwards:** main can keep working, or wait for them with join."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, pthread_create calls clone() with flags such as CLONE_VM, CLONE_FILES and CLONE_THREAD, so the new task shares the parent’s memory and files. On **Windows**, CreateThread (or _beginthreadex in C) creates a kernel thread object and returns a handle."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Create and join** scenario. Watch W1 and W2 appear in the thread table at tick 1."
        ]
      }
    ],
    "summary": [
      "Creating a thread gives it its own stack and a function to run; it then runs alongside its creator."
    ]
  },
  {
    "topicId": "m05-thread-termination",
    "intro": "A thread ends by returning from its function or by calling an exit function. Another thread can wait for it to end (join), or ask it to stop early (cancellation). Cancellation can be asynchronous (immediately) or deferred (at a safe point).",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of asking a cook to stop. You could pull them out of the kitchen at once (asynchronous), possibly leaving the gas on. Or you could tell them to stop at the next safe moment (deferred), after they have turned off the stove."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When a thread ends, its exit value is kept until another thread joins it. Join blocks the caller until the target thread has ended. With deferred cancellation, a cancelled thread only stops at cancellation points, such as certain system calls, so it can release locks and memory first. Asynchronous cancellation stops it at any instruction and can leave shared data broken."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "main joins W1, then W2.",
          "**Tick 0:** main calls join on W1. W1 has not ended, so main blocks.",
          "**Tick 3:** W1 finishes its 3 ticks of work. main wakes up and calls join on W2: blocked again.",
          "**Tick 5:** W2 finishes its 5 ticks. main wakes and continues; both workers are gone."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, pthread_join waits for a thread; pthread_cancel is deferred by default. On **Windows**, WaitForSingleObject on the thread handle waits for it. Windows also has TerminateThread, which kills a thread instantly and is documented as dangerous, because the thread cannot clean up."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Create and join** scenario. Watch main block on join and wake each time a worker ends."
        ]
      }
    ],
    "summary": [
      "A thread ends by returning or exiting; join waits for it. Deferred cancellation stops a thread only at safe points."
    ]
  },
  {
    "topicId": "m05-thread-scheduling",
    "intro": "Thread scheduling decides which thread runs on which core. With process-contention scope (PCS), a thread library chooses among the threads of one process; with system-contention scope (SCS), the kernel chooses among all threads in the system.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a sports club. Inside a team (PCS), the coach decides which team member plays. At the national level (SCS), selectors choose among all players from all teams."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "In the many-to-one and many-to-many models, the library picks which user thread runs on its kernel threads: that is PCS. The kernel then picks which kernel threads get cores: that is SCS. In the one-to-one model there is only SCS: the kernel schedules every thread directly."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Four user threads share two kernel threads.",
          "**PCS:** the library decides that T1 and T2 run first on the two kernel threads, while T3 and T4 wait.",
          "**SCS:** the kernel decides which kernel threads get the two cores.",
          "**In the lab:** T3 only gets a kernel thread when T1 finishes at tick 3, which is the library’s decision, not the kernel’s."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** supports only system scope: pthread_attr_setscope with PTHREAD_SCOPE_PROCESS fails with ENOTSUP. **Windows** threads are also always scheduled by the kernel (SCS). PCS is seen today in language runtimes such as Go’s scheduler and Java virtual threads."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Many-to-many** scenario. The KT column shows the library’s choice (PCS), and the Core column shows the kernel’s (SCS)."
        ]
      }
    ],
    "summary": [
      "PCS: the library picks among a process’s threads. SCS: the kernel picks among all threads. Linux and Windows use SCS."
    ]
  },
  {
    "topicId": "m05-thread-synchronization",
    "intro": "Threads share memory, so when two threads change the same data at the same time, the result can be wrong. Synchronization makes threads take turns on shared data. Module 6 covers it in depth.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of two people updating the same shopping list on paper. Both read “3 apples”, both decide to add one, and both write “4 apples”. They wanted 5. They needed to take turns."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "A simple line like counter++ is really three CPU steps: load the value into a register, add 1, store it back. If another thread runs between the load and the store, it works with the old value, and one update is lost. A lock (mutex) around the three steps makes the other thread wait until the first has finished."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "counter is 0, and threads A and B each run counter++.",
          "**A loads** 0 into its register.",
          "**B loads** 0 too, adds 1, and stores 1.",
          "**A adds** 1 to its old value and stores 1. counter = 1, not 2. With a mutex, B would wait for A to finish, and counter would be 2."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, threads use pthread mutexes built on futexes; on **Windows**, they use SRW locks, critical sections and Interlocked functions. Tools such as ThreadSanitizer (Linux) or the Visual Studio concurrency tools find data races."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Synchronization** lab’s **Race condition** scenario, where two threads lose one increment step by step."
        ]
      }
    ],
    "summary": [
      "Shared data changed by several threads at once can be lost; synchronization makes them take turns."
    ]
  },
  {
    "topicId": "m05-parallelism-vs-concurrency",
    "intro": "Concurrency means several tasks make progress during the same period, possibly by taking turns on one core. Parallelism means several tasks run at the very same instant, on different cores.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of one cook preparing two dishes by switching between them: that is concurrency. Two cooks, each making one dish at the same time: that is parallelism."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "On one core, the scheduler switches between threads quickly, so they all seem to run; only one really runs at each moment. On several cores, threads truly run simultaneously. Concurrency is about structure (dealing with many things); parallelism is about execution (doing many things at once)."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "T1 and T2 each need 6 ticks of CPU; the time slice is 2 ticks.",
          "**One core (concurrency):** T1 runs 2 ticks, then T2 runs 2, and so on. T1 finishes after 10 ticks, T2 after 12.",
          "**Two cores (parallelism):** T1 and T2 run side by side; both finish after 6 ticks.",
          "**Result:** the same work, half the time, because two cores really work at once."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux** and **Windows**, every multithreaded program is concurrent; it is parallel only when the scheduler puts its threads on different cores at the same time. The tools htop (Linux) and Task Manager’s per-core view (Windows) show the cores really in use."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Concurrency** scenario on one core. Then choose **Parallelism** in the list to see the same threads on two cores."
        ]
      }
    ],
    "summary": [
      "Concurrency: tasks take turns on a core. Parallelism: tasks run at the same time on different cores."
    ]
  },
  {
    "topicId": "m05-multicore-programming",
    "intro": "Multicore programming splits a program’s work so that several cores can do it at once. Data parallelism gives each core a part of the data; task parallelism gives each core a different job. Amdahl’s law shows how much faster the program can become.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of painting a fence. Four painters can each paint a quarter (data parallelism). Or one paints, one sands and one fixes boards (task parallelism). But if the paint must first be mixed by one person, adding painters never speeds up the mixing."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "First find the work that can run in parallel, and split it into independent pieces. Each thread works on its piece. The part of the program that cannot be split, the serial part, always runs on one core. Amdahl’s law says the serial part limits the speedup, however many cores are added."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "speedup = 1 / ((1 − p) + p / n)",
            "meaning": "p is the part of the program that can run in parallel, n is the number of cores"
          },
          {
            "expr": "maximum speedup = 1 / (1 − p)",
            "meaning": "the limit with unlimited cores"
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A program is 90% parallel (p = 0.9) and runs on 4 cores (n = 4).",
          "**Serial part:** 1 − 0.9 = 0.1 of the time, not changed by more cores.",
          "**Parallel part:** 0.9 / 4 = 0.225.",
          "**Speedup:** 1 / (0.1 + 0.225) ≈ 3.08×, not 4×. With unlimited cores it can never go above 1 / 0.1 = 10×."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Programs use OpenMP, Intel TBB, Java parallel streams or .NET Parallel.For to split work across cores on both **Linux** and **Windows**. The kernel’s job is to spread the threads over the cores and keep each one near its data in the cache."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Parallelism** scenario. Below the thread table, move the Amdahl sliders (parallel part and cores) and watch the speedup and its limit change."
        ]
      }
    ],
    "summary": [
      "Split work across cores for speed, but the serial part limits the speedup (Amdahl’s law)."
    ]
  },
  {
    "topicId": "m05-thread-local-storage",
    "intro": "Thread-local storage (TLS) gives each thread its own copy of a variable, even though the variable looks global in the code. Changes made by one thread are invisible to the others.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a classroom where every student has their own notebook with the same title on the cover. When one student writes in “My notes”, the other students’ notebooks do not change.",
          "A normal global variable is the classroom whiteboard: everyone writes on the same one."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Local variables already belong to one thread, but only while a function runs. TLS is for data that must live as long as the thread and be reached from any function, without being shared. The classic example is errno, the last error code: if it were shared, one thread’s error would overwrite another’s.",
          "The compiler and the OS find each thread’s copy through a special register that points to the current thread’s data."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "T1 and T2 each run 6 ticks on two cores. Every tick, each thread adds 1 to a shared counter and 1 to its own TLS counter.",
          "**Shared counter:** both threads add to the same variable: it ends at 12.",
          "**T1’s TLS counter:** 6. **T2’s TLS counter:** 6.",
          "The TLS counters never mix, while the shared counter collects everyone’s work (and would need a lock if the adds were not atomic)."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "In C and C++, thread_local (or __thread on Linux, __declspec(thread) on Windows) declares a TLS variable. **Linux** finds each thread’s TLS through the FS register on x86-64; **Windows** keeps it in the thread environment block (TEB), found through the GS register, and also offers TlsAlloc and TlsGetValue."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Parallelism** scenario. Watch the TLS column in the thread table grow separately for each thread, and the shared counter below it grow for both."
        ]
      }
    ],
    "summary": [
      "Thread-local storage gives each thread its own copy of a variable that lives as long as the thread."
    ]
  },
  {
    "topicId": "m05-thread-libraries",
    "intro": "A thread library gives programmers functions to create and manage threads. The main ones are POSIX Pthreads, Windows threads and Java threads. Implicit threading goes further: the programmer marks the work, and a library or compiler creates and manages the threads.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of hiring helpers. You can hire, instruct and pay each one yourself (explicit threads). Or you can tell an agency what needs doing and let it decide how many helpers to send (implicit threading)."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "With explicit libraries, the program calls create, join, and lock functions itself. With implicit threading, it describes the parallel work: OpenMP turns a loop marked with a pragma into threads; fork-join frameworks split a task into subtasks and join them; thread pools and executors run submitted tasks on reused workers. Implicit threading avoids many mistakes because the library handles the details."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Two workers must each do some work, and main waits for both.",
          "**Pthreads:** pthread_create twice, then pthread_join twice.",
          "**Windows:** CreateThread twice, then WaitForMultipleObjects on both handles.",
          "**Java:** new Thread(task).start() twice, then join(). **OpenMP:** #pragma omp parallel creates the threads and joins them at the end of the block, all automatically."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, Pthreads is provided by glibc (NPTL); on **Windows**, the Win32 API provides CreateThread, and C11 threads and std::thread work on both. OpenMP is built into GCC, Clang and MSVC."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Create and join** scenario: the fork-join pattern that every one of these libraries provides."
        ]
      }
    ],
    "summary": [
      "Thread libraries (Pthreads, Windows, Java) create threads explicitly; implicit threading lets a library manage them."
    ]
  },
]);
