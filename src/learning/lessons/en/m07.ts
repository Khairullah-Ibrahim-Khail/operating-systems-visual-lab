import { collect } from './build';
import type { Lesson } from '../lesson.types';

/** Module 7, Deadlocks. Simple English; every topic says what its lab shows. */
export const m07 = collect(<Lesson[]>[
  {
    "topicId": "m07-definition",
    "intro": "A deadlock is a situation where a set of processes are all waiting, and each one is waiting for something that only another process in the set can give. None of them can ever continue.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of two cars meeting on a narrow one-lane bridge from opposite ends. Each driver waits for the other to back up. Neither does, so both wait forever.",
          "Nobody is broken; each is simply waiting for the other."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Processes use resources in three steps: request, use, release. If a resource is busy, the requesting process waits. A deadlock happens when the waiting forms a closed loop: P1 waits for P2, and P2 waits for P1.",
          "A deadlock is different from starvation, where a process could run but keeps being passed over, and from livelock, where processes keep running but make no progress, like two people stepping aside the same way again and again."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "P1 and P2 both need the printer (R1) and the scanner (R2).",
          "**Step 1:** P1 requests the printer and gets it.",
          "**Step 2:** P2 requests the scanner and gets it.",
          "**Step 3:** P1 requests the scanner. It is held by P2, so P1 waits.",
          "**Step 4:** P2 requests the printer. It is held by P1, so P2 waits. Now each waits for the other: a deadlock."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** do not prevent deadlocks between user programs; they leave it to programmers (the “ostrich approach”). But they help find them: Linux’s lockdep checks the kernel’s own lock order, and its hung-task detector reports tasks blocked for more than 120 seconds. On Windows, Resource Monitor’s “Analyze wait chain” shows which thread a frozen program waits for."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Deadlock (one instance each)** scenario: P1 and P2 share one printer (R1) and one scanner (R2). Watch the graph, the device cables and the kernel’s resource manager as each request is granted or refused."
        ]
      }
    ],
    "summary": [
      "A deadlock is a closed loop of processes, each waiting for a resource another one holds."
    ]
  },
  {
    "topicId": "m07-necessary-conditions",
    "intro": "A deadlock can only happen when four conditions are all true at the same time: mutual exclusion, hold and wait, no preemption, and circular wait. They are called the Coffman conditions.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think again of the two cars on the one-lane bridge. Only one car fits at a time (mutual exclusion). Each car keeps its part of the bridge while waiting (hold and wait). Nobody can lift a car away (no preemption). And each car waits for the other (circular wait).",
          "Remove any one of these, for example make the bridge two lanes, and the jam cannot happen."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "**Mutual exclusion:** at least one resource can be used by only one process at a time. **Hold and wait:** a process holds at least one resource while waiting for another. **No preemption:** a resource is only released voluntarily by the process that holds it. **Circular wait:** there is a cycle of processes, each waiting for a resource held by the next.",
          "All four are needed. That is why preventing deadlock means making sure at least one of them can never be true."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Check the four conditions in the printer and scanner deadlock.",
          "**Mutual exclusion:** the printer and the scanner each serve one process at a time.",
          "**Hold and wait:** P1 holds the printer while waiting for the scanner; P2 holds the scanner while waiting for the printer.",
          "**No preemption:** the OS does not take the printer away from P1.",
          "**Circular wait:** P1 waits for P2 and P2 waits for P1. All four hold, so it is a deadlock."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Real systems usually attack one condition. Lock ordering in the **Linux** kernel breaks circular wait; databases break no preemption by rolling back a transaction; **Windows** WaitForMultipleObjects with “wait all” takes several objects at once, which avoids hold and wait."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Deadlock** scenario. When it is stuck, press **Run deadlock detection**: the panel lists the four conditions and shows that all of them hold."
        ]
      }
    ],
    "summary": [
      "Deadlock needs all four: mutual exclusion, hold and wait, no preemption and circular wait."
    ]
  },
  {
    "topicId": "m07-mutual-exclusion",
    "intro": "Mutual exclusion means a resource can be used by only one process at a time. It is the first condition for deadlock: if every resource could be shared, nobody would ever have to wait.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a single toilet in a small café. Only one person can use it at a time. Others must wait outside. A water fountain, in contrast, can be shared easily."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Some resources are naturally non-sharable: a printer in the middle of a page, a mutex, a file opened for writing. Others are sharable: a read-only file can be read by many processes at once.",
          "Mutual exclusion usually cannot be removed, because the resource really cannot be shared. Sometimes spooling helps: processes write print jobs to a disk queue, and only the print spooler talks to the printer."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "P1 holds the printer (R1).",
          "**Request:** P2 asks for the printer too.",
          "**Exclusive:** the printer has only one instance and it is in use, so the kernel cannot give it to P2.",
          "**Wait:** P2 must wait until P1 releases it. Without this rule, both would print onto the same page."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, flock(LOCK_EX) gives exclusive access to a file, while LOCK_SH lets many readers share it; print jobs go through the CUPS spooler. On **Windows**, CreateFile’s share mode decides whether other processes may open the same file, and print jobs go through the print spooler service."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Deadlock (one instance each)** scenario: P1 and P2 share one printer (R1) and one scanner (R2). Watch the graph, the device cables and the kernel’s resource manager as each request is granted or refused."
        ]
      }
    ],
    "summary": [
      "Mutual exclusion: a resource serves one process at a time. It is needed for deadlock, but often cannot be removed."
    ]
  },
  {
    "topicId": "m07-hold-and-wait",
    "intro": "Hold and wait means a process keeps the resources it already has while it waits for more. It is the second condition for deadlock.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a person at a buffet who holds a full plate in one hand and waits in the drinks queue with the other hand empty. Their plate cannot be used by anyone else while they wait."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When a process holds one resource and requests another that is busy, it waits without letting go. If another process does the same in the opposite order, both hold something the other needs.",
          "To prevent it, a process can request all its resources at once before it starts, or must release everything it holds before asking for more. Both waste resources: things are held long before they are used."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Two processes both use the printer and the scanner.",
          "**Hold and wait:** P1 holds the printer and waits for the scanner, which P2 holds.",
          "**All at once instead:** P1 asks for both together. It gets both, prints and scans, and releases both.",
          "**P2** then asks for both and gets both. No one ever holds one while waiting for the other, so no deadlock is possible."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Windows** WaitForMultipleObjects with bWaitAll = TRUE takes all the objects at once or none of them. On **Linux**, programs can use pthread_mutex_trylock: if the second lock is busy, release the first and try again later."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Prevention: lock ordering** scenario. P2 waits for the printer while holding nothing, so it is never holding one resource while waiting for another."
        ]
      }
    ],
    "summary": [
      "Hold and wait: a process keeps what it has while waiting for more. Requesting everything at once prevents it."
    ]
  },
  {
    "topicId": "m07-no-preemption",
    "intro": "No preemption means a resource cannot be taken away from a process; the process must release it by itself. It is the third condition for deadlock.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a library book. Once you have borrowed it, the library cannot snatch it out of your hands; it must wait until you bring it back."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Some resources can be preempted safely because their state can be saved and restored: the CPU (save the registers) and memory (write the pages to disk). Others cannot: taking a printer away in the middle of a page would ruin the output, and taking a mutex away would let shared data be seen half-changed.",
          "To break this condition, the system can take resources from a waiting process and give them back later, which only works for resources whose state can be saved, or with a rollback."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "P1 holds the printer and P2 holds the scanner; each waits for the other.",
          "**Without preemption:** both wait forever.",
          "**With preemption:** the system takes the scanner away from P2 and rolls P2 back to a point before it had the scanner.",
          "**Result:** P1 gets the scanner, finishes and releases both. Then P2 runs again and gets both."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "The CPU and memory are preempted all the time by **Linux** and **Windows** (context switches and paging). Locks are not. Databases such as PostgreSQL and SQL Server break deadlocks by rolling back one transaction, which preempts its locks."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Prevention: lock ordering** scenario. Then open **Recovery by preempting a resource** to see the scanner taken from P2."
        ]
      }
    ],
    "summary": [
      "No preemption: resources are only released voluntarily. CPU and memory can be preempted; printers and locks cannot."
    ]
  },
  {
    "topicId": "m07-circular-wait",
    "intro": "Circular wait means there is a closed chain of processes, each waiting for a resource held by the next one in the chain. It is the fourth condition for deadlock, and the easiest one to prevent.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of four cars at a four-way junction, each waiting for the car on its right to go first. The waiting goes all the way round, so nobody moves."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "In the resource-allocation graph, circular wait is a cycle: P1 → R2 → P2 → R1 → P1. To prevent it, give every resource a number and make every process request resources only in increasing order. Then a cycle is impossible: a process holding resource 2 never waits for resource 1."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Number the printer 1 and the scanner 2.",
          "**Without ordering:** P1 takes the printer then wants the scanner; P2 takes the scanner then wants the printer. Circle: deadlock.",
          "**With ordering:** both must take the printer first. P1 gets it; P2 waits for the printer while holding nothing.",
          "**Result:** P1 takes the scanner, finishes and releases both. Then P2 takes them in order. No circle can form."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "The **Linux** kernel documents a lock order (for example, the mmap lock before page locks), and lockdep warns when code takes locks in an order that could form a cycle. **Windows** drivers follow lock hierarchies, and Driver Verifier’s deadlock detection checks them."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Deadlock** scenario: watch the red cycle P1 → R2 → P2 → R1 → P1 appear in the graph. Then try **Prevention: lock ordering**."
        ]
      }
    ],
    "summary": [
      "Circular wait is a cycle of waiting processes. Taking resources in a fixed order prevents it."
    ]
  },
  {
    "topicId": "m07-rag",
    "intro": "A resource-allocation graph (RAG) shows which process holds which resource and which process is waiting for which resource. Processes are circles, resources are boxes with one dot per instance.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a whiteboard in an office: arrows show who has borrowed which tool (tool → person) and who is waiting for which tool (person → tool). A quick look shows who is stuck behind whom."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "There are two kinds of edges. An **assignment edge** goes from a resource instance to the process that holds it (R → P). A **request edge** goes from a waiting process to the resource it wants (P → R).",
          "If the graph has no cycle, there is no deadlock. If it has a cycle and every resource has only one instance, there is a deadlock. If resources have several instances, a cycle means a deadlock is possible but not certain."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "R1 and R2 have two instances each.",
          "**Holdings:** P2 and P3 hold R1; P1 and P4 hold R2.",
          "**Requests:** P1 waits for R1, and P3 waits for R2. There is a cycle: P1 → R1 → P3 → R2 → P1.",
          "**But:** P4 is not waiting for anything. It finishes and releases its R2, which goes to P3. P3 can then finish, so there is no deadlock, despite the cycle."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Neither **Linux** nor **Windows** keeps a full RAG of all resources, but tools build parts of it: lockdep keeps a graph of lock dependencies in the Linux kernel, and Windows wait-chain traversal (GetThreadWaitChain) follows which thread waits for which object."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Cycle without deadlock** scenario (two instances of each resource). Then open the **Graphs** tab to see the same graph drawn on its own, with the cycle highlighted."
        ]
      }
    ],
    "summary": [
      "A RAG shows holdings (R → P) and requests (P → R). With single instances, a cycle means deadlock."
    ]
  },
  {
    "topicId": "m07-wait-for-graph",
    "intro": "A wait-for graph is a simpler graph that shows only processes. An edge P1 → P2 means P1 is waiting for a resource that P2 holds. It is made from the resource-allocation graph when every resource has one instance.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of writing just “Ali waits for Sara” instead of “Ali waits for the stapler, which Sara has”. You lose the detail of which tool, but the chain of waiting is easier to follow."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Remove the resource boxes from the RAG and join the edges: if P1 requests R and R is held by P2, draw P1 → P2. A deadlock exists exactly when the wait-for graph has a cycle. The kernel can find a cycle with a depth-first search, which takes time proportional to n² for n processes."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "In the RAG, P1 requests R2, which P2 holds; P2 requests R1, which P1 holds.",
          "**P1 → R2 → P2** becomes **P1 → P2**.",
          "**P2 → R1 → P1** becomes **P2 → P1**.",
          "**Cycle:** P1 → P2 → P1. So P1 and P2 are deadlocked."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Databases use wait-for graphs to detect deadlocks between transactions: PostgreSQL checks after deadlock_timeout (1 second by default), MySQL InnoDB checks at once, and both abort one transaction to break the cycle. **Windows** wait-chain traversal builds a wait-for chain for a frozen program."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Deadlock** scenario. Open the **Graphs** tab: the wait-for graph next to the RAG shows the cycle P1 → P2 → P1."
        ]
      }
    ],
    "summary": [
      "A wait-for graph shows only processes; a cycle in it means deadlock (single-instance resources)."
    ]
  },
  {
    "topicId": "m07-prevention",
    "intro": "Deadlock prevention designs the system so that at least one of the four necessary conditions can never be true. Then deadlock is impossible.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of traffic rules that make jams impossible: one-way streets (no circle can form), or a rule that you may only enter a junction if you can also leave it (no holding while waiting)."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "There is one strategy per condition. **Mutual exclusion:** share what can be shared (rarely possible). **Hold and wait:** request all resources at once, or release everything before asking for more. **No preemption:** take resources from a waiting process (only for resources whose state can be saved). **Circular wait:** number the resources and always request them in increasing order.",
          "Prevention is safe but costly: resources sit idle while held early, and processes may wait longer."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "P1 and P2 both need the printer (R1) and scanner (R2). Rule: always take R1 before R2.",
          "**P1** takes R1.",
          "**P2** also wants R1 first, so it waits, holding nothing.",
          "**P1** takes R2, uses both and releases both.",
          "**P2** now takes R1 and then R2. The circle can never close."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Lock ordering is the prevention method used most in practice: the **Linux** kernel’s locking rules and the lockdep checker, and **Windows** driver lock hierarchies. Taking several locks at once (WaitForMultipleObjects with “wait all”) is another."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Prevention: lock ordering** scenario. Compare its graph with the **Deadlock** scenario: the request edge from P2 points to R1, not to a resource held by someone waiting for P2."
        ]
      }
    ],
    "summary": [
      "Prevention makes one of the four conditions impossible, most often circular wait by lock ordering."
    ]
  },
  {
    "topicId": "m07-avoidance",
    "intro": "Deadlock avoidance lets processes request resources freely, but grants a request only if the system stays in a safe state afterwards. It needs to know in advance the maximum each process may ask for.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a bank that lends money. Before approving a loan, the banker checks that, even if every customer later asks for their full credit limit, there is an order in which all can be served and repay. If not, the loan waits."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each process declares its maximum need. On every request, the system pretends to grant it and runs the safety algorithm: is there an order in which every process can still get its maximum and finish? If yes, the request is granted. If not, the process waits, even though the resources are free.",
          "Prevention restricts how processes request resources; avoidance allows any order but checks each request."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Silberschatz’s example: A has 10 units, B has 5, C has 7. Available is (3, 3, 2). The Need of each process is Max − Allocation: P0 (7, 4, 3), P1 (1, 2, 2), P2 (6, 0, 0), P3 (0, 1, 1), P4 (4, 3, 1).",
          "**P1:** Need (1, 2, 2) ≤ Work (3, 3, 2). P1 can finish and return (2, 0, 0): Work = (5, 3, 2).",
          "**P3:** (0, 1, 1) ≤ (5, 3, 2). Work = (7, 4, 3). **P4:** (4, 3, 1) ≤ (7, 4, 3). Work = (7, 4, 5).",
          "**P0:** (7, 4, 3) ≤ (7, 4, 5). Work = (7, 5, 5). **P2:** (6, 0, 0) ≤ (7, 5, 5). Work = (10, 5, 7).",
          "All five can finish, so the state is safe, with the safe sequence P1, P3, P4, P0, P2."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Avoidance is rarely used in general-purpose systems such as **Linux** and **Windows**, because programs do not declare their maximum needs in advance. It is used in some embedded and real-time systems, and the idea appears in admission control (refusing new work that could overload the system)."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Safety algorithm** scenario: five processes, resource types A (10 printers), B (5 scanners) and C (7 disks). Watch Work grow as each process could finish and give its units back."
        ]
      }
    ],
    "summary": [
      "Avoidance grants a request only if a safe sequence still exists afterwards."
    ]
  },
  {
    "topicId": "m07-detection",
    "intro": "Deadlock detection lets deadlocks happen and then finds them. The system checks regularly, or when something seems stuck, whether a set of processes is deadlocked.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a traffic control centre that does not stop jams in advance, but watches the cameras. When cars have not moved for a long time, it checks whether they are blocking each other in a circle."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "With single-instance resources, the detector looks for a cycle in the wait-for graph. With several instances, it runs an algorithm like the safety algorithm, but uses the current requests instead of the maximum needs: any process whose request can be met is assumed to finish and release what it holds. Processes that can never be marked finished are deadlocked.",
          "Running detection often finds deadlocks quickly but costs CPU time; running it rarely is cheap but leaves processes stuck longer."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "P1 holds R1 and waits for R2; P2 holds R2 and waits for R1. Available: nothing.",
          "**P1:** its request for R2 cannot be met with nothing available. Not marked.",
          "**P2:** its request for R1 cannot be met either. Not marked.",
          "**Result:** no process can be marked as able to finish, so P1 and P2 are deadlocked."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "The **Linux** kernel’s hung-task detector (khungtaskd) warns when a task has been blocked for 120 seconds, and lockdep detects lock-order problems. **Windows** has wait-chain traversal for frozen programs and Driver Verifier for drivers. Databases detect deadlocks between transactions with wait-for graphs."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Deadlock** scenario. When it stops, press **Run deadlock detection**: the deadlocked processes, the cycle and the four conditions are shown."
        ]
      }
    ],
    "summary": [
      "Detection lets deadlocks happen, then finds processes that can never finish."
    ]
  },
  {
    "topicId": "m07-recovery",
    "intro": "Deadlock recovery breaks a deadlock after it has been detected. There are two ways: terminate one or more processes, or preempt resources from them.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a jammed junction. The police can tow one car away (terminate a process), or make one car back up so the others can pass (preempt and roll back)."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "**Termination:** abort all deadlocked processes, or abort them one at a time until the cycle disappears. **Preemption:** take a resource from a victim, give it to another process, and roll the victim back to a safe point to restart later.",
          "Either way the system chooses a victim, trying to lose the least work: for example the process with the lowest priority, the one that has run for the shortest time, or the one holding the fewest resources."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "P1 holds the printer, P2 holds the scanner, and each waits for the other.",
          "**Option A, termination:** abort P2. Its scanner is released and given to P1. P1 finishes.",
          "**Option B, preemption:** take the scanner from P2 and roll P2 back. P1 finishes and releases both; then P2 runs again and finishes too.",
          "Option A loses P2’s work completely; option B only loses the part P2 must redo."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "For programs, **Linux** and **Windows** leave recovery to the user: kill the frozen process (kill, or End task in Task Manager). Databases recover automatically: they roll back one transaction (the victim) and report a deadlock error so the program can retry."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Recovery by aborting a process** scenario. In the **Deadlock** scenario you can also choose the recovery yourself after detection."
        ]
      }
    ],
    "summary": [
      "Recovery breaks a deadlock by terminating a process or by preempting its resources."
    ]
  },
  {
    "topicId": "m07-resource-preemption",
    "intro": "Resource preemption breaks a deadlock by taking resources away from some processes and giving them to others. Three questions must be answered: which victim, how to roll it back, and how to avoid starving it.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a shared meeting room booked by two teams who each need a second room the other holds. The manager tells one team to give up its room, pack up, and start their meeting again later."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "**Selecting a victim:** choose the process whose loss costs least, such as the fewest resources held or the least time already run. **Rollback:** the victim must return to a safe earlier state; the simplest is a total rollback (restart), better is to roll back only as far as needed. **Starvation:** if the same process is always chosen, it never finishes, so the number of rollbacks is counted in the cost."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The printer and scanner deadlock again.",
          "**Victim:** P2, chosen because it has done less work.",
          "**Preempt:** the scanner is taken from P2, and P2 is rolled back to before it got the scanner.",
          "**Continue:** P1 gets the scanner, finishes, and releases both. P2 then runs again, gets both, and finishes. Nobody was killed."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Databases do exactly this: SQL Server chooses the deadlock victim with the lowest DEADLOCK_PRIORITY and the least work to roll back, and the transaction can be retried. **Linux** and **Windows** preempt CPU and memory all the time, but not locks held by programs."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Recovery by preempting a resource** scenario. Watch the scanner’s allocation edge move from P2 to P1, and P2 run again afterwards."
        ]
      }
    ],
    "summary": [
      "Preemption takes resources from a victim and rolls it back; victims must be chosen fairly to avoid starvation."
    ]
  },
  {
    "topicId": "m07-process-termination",
    "intro": "Recovery by process termination breaks a deadlock by aborting processes. The system can abort all deadlocked processes at once, or abort them one at a time until the deadlock disappears.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a jammed junction again. The police can tow away every car in the jam at once (fast, but everyone loses), or tow one car at a time and check after each whether traffic can move."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "**Abort all:** simple and certain, but all their work is lost. **Abort one at a time:** less work lost, but after each abort the detection algorithm must run again to see whether the deadlock is gone.",
          "The order of victims considers priority, how long each has run and how long it still needs, how many resources it holds, and whether it is interactive or a background job. Aborting a process in the middle of an update can leave files inconsistent."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "P1 holds the printer and waits for the scanner; P2 holds the scanner and waits for the printer.",
          "**Abort one:** the system aborts P2. P2’s scanner is released.",
          "**Check:** P1’s request for the scanner can now be granted, so the cycle is gone.",
          "**Result:** P1 finishes. Only P2’s work was lost, and P2 can be started again later."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, a user ends a stuck process with kill (SIGTERM, then SIGKILL); on **Windows**, with Task Manager’s End task or taskkill. The kernels then release everything the process held: memory, open files and locks."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Recovery by aborting a process** scenario. Watch P2 become aborted, its scanner go to P1, and P1 finish."
        ]
      }
    ],
    "summary": [
      "Termination aborts all deadlocked processes, or one at a time until the cycle is gone."
    ]
  },
  {
    "topicId": "m07-bankers",
    "intro": "The Banker’s algorithm, by Dijkstra, is a deadlock-avoidance algorithm for resources with several instances. Before granting a request, it checks that the system would still be in a safe state.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a banker with a fixed amount of cash and several customers, each with a credit limit. The banker only lends money if, afterwards, there is still an order in which every customer could borrow up to their limit, finish their project and repay."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The system keeps four tables: **Available** (free units of each type), **Max** (the most each process may ask for), **Allocation** (what each holds now) and **Need** (Max − Allocation). For a request: if it is more than the process’s Need, it is an error; if it is more than Available, the process waits. Otherwise the system pretends to grant it and runs the safety algorithm. Safe: grant it. Unsafe: undo it and make the process wait."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "Need = Max − Allocation",
            "meaning": "what each process may still request"
          },
          {
            "expr": "grant if Request ≤ Need, Request ≤ Available, and the new state is safe",
            "meaning": "otherwise the process waits"
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Start with the Silberschatz state, where Available is (3, 3, 2). P1 asks for (1, 0, 2).",
          "**Checks:** (1, 0, 2) ≤ P1’s Need (1, 2, 2), and ≤ Available (3, 3, 2).",
          "**Pretend:** Available becomes (2, 3, 0); P1’s Allocation becomes (3, 0, 2) and its Need (0, 2, 0).",
          "**Safety:** P1, P3, P4, P0, P2 can still finish in that order, so the request is **granted**.",
          "Later, P0 asks for (0, 2, 0). It is available, but afterwards Available would be (2, 1, 0) and no process’s Need fits. Unsafe, so P0 must wait."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "The Banker’s algorithm is a teaching classic but is rarely used in **Linux** or **Windows**, because programs do not know their maximum needs in advance and the check costs time on every request. Its idea of checking before granting appears in admission control."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Request granted: P1 (1, 0, 2)** scenario. The Tables tab shows Available, Max, Allocation and Need; the 3D and 2D views show the printers, scanners and disks being handed out."
        ]
      }
    ],
    "summary": [
      "Banker’s algorithm: pretend to grant the request, run the safety algorithm, and grant only if the state stays safe."
    ]
  },
  {
    "topicId": "m07-safe-state",
    "intro": "A state is safe if there is at least one order, a safe sequence, in which every process can get everything it may still need and finish. In a safe state, deadlock cannot happen.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a group of friends sharing 10 euros of change. The situation is safe if they can take turns: one friend borrows what they need, finishes, gives it all back, and that is enough for the next friend, and so on until everyone is done."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The safety algorithm starts with Work = Available and marks every process as unfinished. It looks for an unfinished process whose Need ≤ Work. If it finds one, it assumes the process finishes and gives back its Allocation: Work = Work + Allocation. It repeats until all processes are finished (safe) or none can be found (unsafe)."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Silberschatz’s example: A has 10 units, B has 5, C has 7. Available is (3, 3, 2). The Need of each process is Max − Allocation: P0 (7, 4, 3), P1 (1, 2, 2), P2 (6, 0, 0), P3 (0, 1, 1), P4 (4, 3, 1).",
          "**P1:** Need (1, 2, 2) ≤ Work (3, 3, 2). P1 can finish and return (2, 0, 0): Work = (5, 3, 2).",
          "**P3:** (0, 1, 1) ≤ (5, 3, 2). Work = (7, 4, 3). **P4:** (4, 3, 1) ≤ (7, 4, 3). Work = (7, 4, 5).",
          "**P0:** (7, 4, 3) ≤ (7, 4, 5). Work = (7, 5, 5). **P2:** (6, 0, 0) ≤ (7, 5, 5). Work = (10, 5, 7).",
          "All five can finish, so the state is safe, with the safe sequence P1, P3, P4, P0, P2."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "General-purpose systems such as **Linux** and **Windows** do not check for safe states, since programs never declare their maximum needs. The idea is used where needs are known in advance, as in some real-time and embedded systems."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Safety algorithm** scenario: five processes, resource types A (10 printers), B (5 scanners) and C (7 disks). Watch Work grow as each process could finish and give its units back."
        ]
      }
    ],
    "summary": [
      "A safe state has a safe sequence in which every process can finish; deadlock is then impossible."
    ]
  },
  {
    "topicId": "m07-unsafe-state",
    "intro": "An unsafe state is a state with no safe sequence. It is not a deadlock yet, but deadlock may follow if processes ask for their maximum needs. Avoidance never enters an unsafe state.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a banker who has lent so much that, if every customer suddenly asked for their full credit limit, the bank could not serve anyone completely. Nobody is stuck yet, but the bank has lost its safety margin."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "In an unsafe state, the safety algorithm cannot find any process whose Need ≤ Work. Whether a real deadlock happens depends on what the processes actually do next: some may finish without asking for their full maximum. The Banker’s algorithm does not take that chance; it refuses any request that would lead to an unsafe state."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "After P1’s request was granted, Available is (2, 3, 0). Now P0 asks for (0, 2, 0).",
          "**Pretend:** Available would become (2, 1, 0).",
          "**Check:** P0 needs (7, 2, 3), P1 (0, 2, 0), P2 (6, 0, 0), P3 (0, 1, 1), P4 (4, 3, 1). None fits in (2, 1, 0).",
          "**Result:** no safe sequence exists, so the state would be unsafe. The request is denied and P0 waits, even though (0, 2, 0) is actually free."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Since **Linux** and **Windows** do not do avoidance, they can enter unsafe states without knowing it; that is why they rely on careful lock ordering and on tools that detect deadlocks afterwards."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Request denied: P0 (0, 2, 0)** scenario. Watch the safety check fail at every process."
        ]
      }
    ],
    "summary": [
      "Unsafe means no safe sequence exists; deadlock is possible but not certain."
    ]
  },
  {
    "topicId": "m07-safe-sequence",
    "intro": "A safe sequence is an order of all the processes such that each one can get its remaining needs from the free resources plus the resources released by all the processes before it.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a group of friends sharing tools. A safe order is one where the first friend can finish with the free tools, then returns them, and the returned tools are enough for the next friend, and so on to the last."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "For an order P_a, P_b, P_c, …, check each in turn: its Need must be ≤ Work, where Work starts as Available and grows by the Allocation of every process already finished. If every process passes, the order is a safe sequence. There can be several safe sequences; one is enough for the state to be safe."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Silberschatz’s example: A has 10 units, B has 5, C has 7. Available is (3, 3, 2). The Need of each process is Max − Allocation: P0 (7, 4, 3), P1 (1, 2, 2), P2 (6, 0, 0), P3 (0, 1, 1), P4 (4, 3, 1).",
          "**P1:** Need (1, 2, 2) ≤ Work (3, 3, 2). P1 can finish and return (2, 0, 0): Work = (5, 3, 2).",
          "**P3:** (0, 1, 1) ≤ (5, 3, 2). Work = (7, 4, 3). **P4:** (4, 3, 1) ≤ (7, 4, 3). Work = (7, 4, 5).",
          "**P0:** (7, 4, 3) ≤ (7, 4, 5). Work = (7, 5, 5). **P2:** (6, 0, 0) ≤ (7, 5, 5). Work = (10, 5, 7).",
          "All five can finish, so the state is safe, with the safe sequence P1, P3, P4, P0, P2."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Safe sequences are part of the Banker’s algorithm, which **Linux** and **Windows** do not use for programs; the idea shows how releasing resources in the right order lets everyone finish."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Safety algorithm** scenario. The safe sequence grows step by step in the Tables tab, and the units turn green as each process “gives them back”."
        ]
      }
    ],
    "summary": [
      "A safe sequence is an order in which each process can finish using free resources plus those released before it."
    ]
  },
]);
