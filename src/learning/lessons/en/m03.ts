import { collect } from './build';
import type { Lesson } from '../lesson.types';

/** Module 3, Process Management. Simple English; every topic says what its lab shows. */
export const m03 = collect(<Lesson[]>[
  {
    "topicId": "m03-program-vs-process",
    "intro": "A program is a passive file on disk that contains instructions. A process is a program in execution: it has its own memory, registers, open files and state. One program can be running as many processes at the same time.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a recipe and cooking. The recipe in a book is the program: it does nothing on its own. Each time someone cooks from it, that is a process, with their own ingredients, their own progress and their own kitchen. Three people can cook the same recipe at once."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When you start a program, the operating system creates a process: it gives it an address space, loads the code from the file, creates a stack and a heap, and makes a process control block (PCB) to track it. The file on disk is not changed. Starting the program again creates another, independent process."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The program file /bin/ls is on disk. bash runs it.",
          "**Process:** bash forks, and the child process execs ls. Now ls is a process with its own PID.",
          "**Two at once:** run ls in two terminals and there are two ls processes with different PIDs, both from the same file.",
          "**fork(); fork();** a program calling fork twice ends up as four processes, all running the same code."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, ps -e lists processes, and /proc/<pid>/exe points to the program file each one runs. On **Windows**, Task Manager’s Details tab shows several processes for one program (for example many chrome.exe processes), each with its own PID."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **fork(); fork();** scenario. Watch one program turn into four processes in the process tree."
        ]
      }
    ],
    "summary": [
      "A program is a file of instructions; a process is one running instance of it, with its own memory and state."
    ]
  },
  {
    "topicId": "m03-process-definition",
    "intro": "A process is a program in execution. Its memory is divided into regions: the text (code), the data (global variables), the heap (memory allocated while running) and the stack (function calls and local variables).",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a desk where you work on a project. The instructions you follow are pinned up (text), your fixed notes are in a folder (data), your scrap paper grows as you need it (heap), and a pile of sticky notes tracks where you are in each task (stack)."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The **text** region holds the machine code, read-only and shareable between processes of the same program. The **data** region holds global and static variables. The **heap** grows upward as the program calls malloc or new. The **stack** grows downward: each function call pushes a frame with its local variables and return address. Besides memory, a process has registers, a program counter, open files and a state."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A small C program has a global counter, calls malloc(100) and calls a function f().",
          "**Text:** the compiled code of main and f.",
          "**Data:** the global counter.",
          "**Heap:** the 100 bytes from malloc.",
          "**Stack:** a frame for main, and on top of it a frame for f with its local variables and the address to return to."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, cat /proc/<pid>/maps or pmap <pid> shows a process’s regions: the program file, [heap], [stack] and shared libraries. On **Windows**, Sysinternals VMMap shows the same: image, heap, stack and mapped files."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Memory** lab’s sharing view: the parent process starts with four pages, code, data, heap and stack, and you can watch what happens to them on fork()."
        ]
      }
    ],
    "summary": [
      "A process’s memory has text (code), data (globals), heap (dynamic) and stack (calls)."
    ]
  },
  {
    "topicId": "m03-process-states",
    "intro": "A process moves between states during its life: new, ready, running, blocked (waiting) and terminated. Events such as being scheduled, waiting for I/O or finishing move it from one state to another.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a patient in a clinic: they register (new), sit in the waiting room (ready), see the doctor (running), are sent for a blood test and wait for the results (blocked), go back to the waiting room, and finally leave (terminated)."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "**New:** being created. **Ready:** in memory, waiting for the CPU. **Running:** on a CPU. **Blocked:** waiting for an event, such as I/O finishing. **Terminated:** finished. The scheduler moves processes between Ready and Running; I/O requests and interrupts move them into and out of Blocked."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Processes A and B start in New.",
          "**Admit:** the long-term scheduler admits both; they become Ready.",
          "**Dispatch:** A runs. It reads the disk, so A becomes Blocked, and B is dispatched.",
          "**Timeout:** the timer interrupt ends B’s time slice; B goes back to Ready. The disk interrupt makes A Ready.",
          "**Exit:** A runs and exits; then B runs and exits. Every arrow of the five-state model was used once."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, ps shows states R (running or ready), S (sleeping, interruptible), D (waiting for I/O, uninterruptible), T (stopped) and Z (zombie). On **Windows**, Process Explorer shows thread states such as Ready, Running and Waiting; a process is “running” while any thread exists."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Five-state model** scenario. Watch processes A and B move along the arrows of the state diagram, and read which scheduler or interrupt causes each move."
        ]
      }
    ],
    "summary": [
      "Processes move between new, ready, running, blocked and terminated as events happen."
    ]
  },
  {
    "topicId": "m03-five-state-model",
    "intro": "The five-state model describes a process with five states, New, Ready, Running, Blocked and Exit, and the transitions between them: admit, dispatch, timeout, event wait, event occurs and release.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a theme-park ride. You buy a ticket (New), join the queue (Ready), ride (Running), and sometimes the ride stops and you must wait off it until it is fixed (Blocked); at the end you leave (Exit). You can never jump from the street straight onto the ride."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "**Admit:** New → Ready. **Dispatch:** Ready → Running. **Timeout:** Running → Ready, when the time slice ends. **Event wait:** Running → Blocked, for example on an I/O request. **Event occurs:** Blocked → Ready, when the I/O completes. **Release:** Running → Exit.",
          "Some moves are impossible: a Blocked process cannot go straight to Running, because when its event happens it must wait for the CPU like everyone else."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Processes A and B start in New.",
          "**Admit:** the long-term scheduler admits both; they become Ready.",
          "**Dispatch:** A runs. It reads the disk, so A becomes Blocked, and B is dispatched.",
          "**Timeout:** the timer interrupt ends B’s time slice; B goes back to Ready. The disk interrupt makes A Ready.",
          "**Exit:** A runs and exits; then B runs and exits. Every arrow of the five-state model was used once."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Real kernels have more states, but the idea is the same. **Linux** marks a task TASK_RUNNING (ready or running) or TASK_INTERRUPTIBLE / TASK_UNINTERRUPTIBLE (blocked). **Windows** threads have Ready, Standby, Running, Waiting and Terminated, plus Transition when their stack is paged out."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Five-state model** scenario. Watch processes A and B move along the arrows of the state diagram, and read which scheduler or interrupt causes each move."
        ]
      }
    ],
    "summary": [
      "Five states, six transitions: admit, dispatch, timeout, event wait, event occurs, release."
    ]
  },
  {
    "topicId": "m03-seven-state-model",
    "intro": "The seven-state model adds two suspended states to the five-state model: Blocked/Suspend and Ready/Suspend. A suspended process has been moved out of main memory to disk to free memory.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a restaurant that is full. A group that is waiting for their food to be cooked is asked to wait in the bar next door (suspend) so a new group can sit. When their food is ready, they still have to come back to a table before they can eat."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When memory is short, the medium-term scheduler swaps out a process, usually a blocked one. **Blocked → Blocked/Suspend:** swapped out while waiting. **Blocked/Suspend → Ready/Suspend:** its event happened while it was on disk. **Ready/Suspend → Ready:** swapped back in. A Ready process can also be suspended.",
          "The two extra states are needed because a process can be waiting and out of memory at the same time, and these are independent facts."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A and B are admitted; A runs and reads the disk, so A is Blocked.",
          "**Swap out:** memory is needed, so the medium-term scheduler moves A to disk: Blocked/Suspend.",
          "**B runs** while A is out of memory.",
          "**Disk interrupt:** A’s I/O is done, but A is still on disk, so it becomes Ready/Suspend, not Ready.",
          "**Swap in:** A is brought back into memory (Ready). After B exits, A runs and exits."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Modern **Linux** and **Windows** rarely swap whole processes; they page out individual pages instead. But they still suspend: Linux stops a process with SIGSTOP (state T), and Windows suspends UWP apps in the background and can trim their working sets to free memory."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Seven-state model (suspension)** scenario. Watch A leave memory while it waits for the disk, become Ready/Suspend when the disk finishes, and come back before it runs."
        ]
      }
    ],
    "summary": [
      "Suspended states mean “out of memory”: Blocked/Suspend and Ready/Suspend, added to the five states."
    ]
  },
  {
    "topicId": "m03-creation",
    "intro": "Process creation is how a new process is made: by a running process (the parent) asking the operating system to start a child. The OS gives the new process an ID, memory, a PCB and resources, and makes it ready to run.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of opening a new branch of a shop. Head office registers it (an ID), finds a building (memory), writes its records (PCB), gives it stock (resources) and then opens the doors (ready)."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Processes are created at system start, by a user starting a program, by a running program, or by a batch job starting. The OS: assigns a unique process ID; allocates the address space; initialises the PCB (state, registers, priority); sets up links such as the parent and open files; and puts the process in the ready queue.",
          "**Unix** splits creation in two: fork() copies the parent, and exec() loads a new program. **Windows** does both at once with CreateProcess."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "cmd.exe (PID 1200) starts notepad.exe.",
          "**CreateProcess:** Windows creates a new process object (PID 1204), maps notepad.exe into a new address space and creates its first thread.",
          "**Handle:** cmd receives a handle to the new process and can wait on it.",
          "**Run:** notepad becomes ready and runs. cmd calls WaitForSingleObject and waits until it exits."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, fork() (implemented with clone()) followed by execve() creates processes; posix_spawn() does both in one call. On **Windows**, CreateProcess creates the process and its first thread together; there is no fork."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the Windows **CreateProcess → wait → CloseHandle** scenario. Switch to Linux to compare with fork and exec."
        ]
      }
    ],
    "summary": [
      "Creating a process gives it an ID, memory, a PCB and resources, then makes it ready."
    ]
  },
  {
    "topicId": "m03-termination",
    "intro": "Process termination is how a process ends: normally, by calling exit, or abnormally, by an error or by being killed. The OS frees its resources and passes its exit status to the parent.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of an employee leaving a company. They hand back their keys and laptop (resources), and HR records why they left (exit status) and tells their manager (the parent)."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "A process ends normally with exit(status) or by returning from main. It can also end because of an error (dividing by zero, an invalid memory access) or because another process kills it. The OS then closes its files, frees its memory and other resources, and keeps a small record with the exit status until the parent collects it with wait()."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "bash forks child 101, which execs ls.",
          "**ls finishes** and calls exit(0).",
          "**Clean-up:** the kernel frees ls’s memory and closes its files. Only a small record with status 0 remains.",
          "**wait:** bash was blocked in wait(); it wakes up, gets status 0, and the record is removed."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, exit status 0 means success; a process killed by a signal reports that signal (bash shows 128 + the signal number, for example 137 for SIGKILL). On **Windows**, ExitProcess or TerminateProcess ends a process; the exit code is read with GetExitCodeProcess."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **fork → exec → wait** scenario. Watch bash (PID 100) fork child 101, the child become ls, and bash wake up when ls exits."
        ]
      }
    ],
    "summary": [
      "A process ends by exit, by error or by being killed; the OS frees its resources and keeps its exit status for the parent."
    ]
  },
  {
    "topicId": "m03-suspension",
    "intro": "Suspending a process means taking it out of competition for the CPU, and often moving it out of main memory, without ending it. It can be suspended to free memory, at a user’s request, or by its parent.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of pausing a film and putting the disc back in its case so someone else can use the player. The film is not finished; you can continue later from the same point."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When memory is short, the medium-term scheduler swaps out a process: its pages are written to disk and it enters a suspended state. A user or parent can also suspend a process, for example with Ctrl+Z in a terminal. A suspended process is not scheduled until it is resumed."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A and B are admitted; A runs and reads the disk, so A is Blocked.",
          "**Swap out:** memory is needed, so the medium-term scheduler moves A to disk: Blocked/Suspend.",
          "**B runs** while A is out of memory.",
          "**Disk interrupt:** A’s I/O is done, but A is still on disk, so it becomes Ready/Suspend, not Ready.",
          "**Swap in:** A is brought back into memory (Ready). After B exits, A runs and exits."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, Ctrl+Z sends SIGTSTP and kill -STOP sends SIGSTOP; the process shows state T, and fg or kill -CONT resumes it. On **Windows**, Resource Monitor and Process Explorer can suspend a process (all its threads), and the system suspends background UWP apps."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Seven-state model (suspension)** scenario. Watch A leave memory while it waits for the disk, become Ready/Suspend when the disk finishes, and come back before it runs."
        ]
      }
    ],
    "summary": [
      "Suspension pauses a process, often moving it out of memory, without ending it."
    ]
  },
  {
    "topicId": "m03-resumption",
    "intro": "Resuming a process brings a suspended process back so it can run again: it is swapped back into memory if needed and returns to the Ready (or Blocked) state.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of taking the paused film out of its case again and putting it back in the player. It continues exactly where it stopped."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "A process in Ready/Suspend is swapped in by the medium-term scheduler and becomes Ready. A process in Blocked/Suspend whose event has not yet happened can also be swapped in and becomes Blocked. Nothing in the process changes: its registers and memory are restored exactly."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A and B are admitted; A runs and reads the disk, so A is Blocked.",
          "**Swap out:** memory is needed, so the medium-term scheduler moves A to disk: Blocked/Suspend.",
          "**B runs** while A is out of memory.",
          "**Disk interrupt:** A’s I/O is done, but A is still on disk, so it becomes Ready/Suspend, not Ready.",
          "**Swap in:** A is brought back into memory (Ready). After B exits, A runs and exits."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, SIGCONT (kill -CONT, or fg in a shell) resumes a stopped process, and swapped pages come back on demand through page faults. On **Windows**, resuming a suspended process resumes all its threads (NtResumeProcess); trimmed pages come back through page faults as well."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Seven-state model (suspension)** scenario. Watch A leave memory while it waits for the disk, become Ready/Suspend when the disk finishes, and come back before it runs."
        ]
      }
    ],
    "summary": [
      "Resuming swaps a suspended process back in and makes it ready (or blocked) again."
    ]
  },
  {
    "topicId": "m03-pcb",
    "intro": "The process control block (PCB) is the kernel’s record of one process. It holds everything the OS needs to manage and restart the process: its ID, state, saved registers, scheduling information, memory information, open files and accounting data.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a patient’s file at a hospital: name and number, current condition, medicines given, the doctor responsible, and where they are. Any doctor can pick up the file and continue the treatment."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "A PCB typically holds: the **process ID** and parent ID; the **state**; the **program counter and registers**, saved when the process leaves the CPU; **scheduling data** such as priority and queue links; **memory data** such as the page-table pointer; the list of **open files**; and **accounting** such as CPU time used.",
          "On a context switch the CPU’s registers are saved into the old process’s PCB and loaded from the new one."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "bash (PID 100) forks child 101.",
          "**New PCB:** the kernel creates a PCB for 101: parent 100, state Ready, a copy of bash’s registers and open files, and its own page tables.",
          "**exec:** the child loads ls; its PCB keeps PID 101 but its memory information now describes ls.",
          "**exit:** the PCB stays (as a zombie record with the exit status) until bash calls wait()."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux** the PCB is struct task_struct (several kilobytes, defined in include/linux/sched.h); /proc/<pid>/status shows many of its fields. On **Windows** it is split into EPROCESS (process) and ETHREAD/KTHREAD (each thread); the debugger command !process shows it."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **fork → exec → wait** scenario. The process table shows each PCB’s PID, parent, state and program as they change."
        ]
      }
    ],
    "summary": [
      "The PCB is the kernel’s record of a process: ID, state, registers, scheduling, memory and files."
    ]
  },
  {
    "topicId": "m03-process-queues",
    "intro": "The operating system keeps processes in queues, linked lists of PCBs: a job queue of all processes, a ready queue of those waiting for the CPU, and device or wait queues of those waiting for an event.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of an airport. Passengers in the check-in queue, at the security queue, and at the gate are all in different lines. Each person is in exactly one line at a time and moves from line to line."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each PCB has link fields that put it in one queue. When a process becomes ready, its PCB is added to the ready queue; when it is dispatched, it leaves; when it starts I/O, its PCB joins that device’s queue; when the I/O is done, it goes back to the ready queue. The scheduler only ever looks at the ready queue."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "EDITOR runs for 1 tick, then needs 3 ticks of disk I/O.",
          "**Running:** EDITOR is on the CPU, in no queue.",
          "**Device queue:** it starts its disk read and its PCB moves to the disk queue; the scheduler picks the next process from the ready queue.",
          "**Ready queue:** after 3 ticks the disk interrupt moves EDITOR back to the end of the ready queue."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** keeps one run queue per CPU (for normal tasks a red-black tree ordered by virtual runtime) and wait queues (wait_queue_head_t) for every event. **Windows** keeps per-processor ready queues, one list per priority level, and threads waiting on objects are linked to those objects."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the CPU Scheduling lab with the **I/O-bound vs CPU-bound** workload. Watch EDITOR and WEB leave the CPU for the disk queue after each short burst, while BATCH keeps using the CPU."
        ]
      }
    ],
    "summary": [
      "PCBs move between the ready queue and device or wait queues as processes run and wait."
    ]
  },
  {
    "topicId": "m03-ready-queue",
    "intro": "The ready queue holds the processes that are in memory and ready to run, waiting only for a CPU. The short-term scheduler picks the next process to run from it.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of the queue at a single ticket counter. Everyone in the line is ready to be served; only the order is decided by the rules, for example first come, first served."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "A process enters the ready queue when it is admitted, when its time slice ends, or when the event it was waiting for happens. It leaves when it is dispatched. The queue’s order depends on the scheduling algorithm: arrival order for FCFS, shortest burst first for SJF, priority order, and so on."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Stallings workload with FCFS: A arrives at 0 (needs 3), B at 2 (6), C at 4 (4), D at 6 (5), E at 8 (2).",
          "**Time 0 to 3:** A runs; B joins the ready queue at 2.",
          "**Time 3:** B is dispatched and runs until 9. Meanwhile C, D and E arrive and wait in the ready queue: C, D, E.",
          "**Time 9 to 20:** C runs (9 to 13), then D (13 to 18), then E (18 to 20)."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, vmstat’s r column and the load average count tasks that are running or in the run queues; each CPU has its own run queue. On **Windows**, the Performance Monitor counter System\\Processor Queue Length shows the ready threads waiting."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the CPU Scheduling lab with the **Stallings** workload and FCFS. Watch the ready-queue cards line up and leave one by one."
        ]
      }
    ],
    "summary": [
      "The ready queue holds processes waiting only for the CPU; the scheduler picks from it."
    ]
  },
  {
    "topicId": "m03-waiting-queue",
    "intro": "A waiting queue (wait queue) holds processes that are blocked until some event happens: an I/O completing, a lock being released, a message arriving or a child exiting. There is one wait queue per event.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of customers at a dry cleaner who have handed in their clothes and are sitting down until their number is called. They are not in the queue for the counter; they are waiting for one specific thing."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When a running process must wait, the kernel sets its state to Blocked, adds its PCB to the wait queue of that event, and schedules another process. When the event happens, for example the disk interrupt arrives, the kernel removes one or all waiting processes from that queue, sets them to Ready, and adds them to the ready queue."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "WEB runs for 3 ticks, then waits 2 ticks for the disk.",
          "**Block:** WEB’s PCB moves to the disk’s wait queue; it uses no CPU time.",
          "**Others run:** the scheduler runs BATCH or EDITOR meanwhile.",
          "**Wake:** when the disk interrupt says WEB’s data is ready, WEB moves from the wait queue to the ready queue and later runs its last 3 ticks."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, every blocking point has a wait queue (wait_queue_head_t); tasks sleep with wait_event() and are woken with wake_up(). On **Windows**, a waiting thread is linked to the dispatcher object it waits on (an event, mutex, semaphore or process), and the object’s signal wakes it."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the CPU Scheduling lab with the **I/O-bound vs CPU-bound** workload. Watch EDITOR and WEB leave the CPU for the disk queue after each short burst, while BATCH keeps using the CPU."
        ]
      }
    ],
    "summary": [
      "A wait queue holds processes blocked on one event; the event moves them back to the ready queue."
    ]
  },
  {
    "topicId": "m03-device-queues",
    "intro": "A device queue is the wait queue for one I/O device: the list of processes waiting for that device to finish their requests. Each device, such as a disk or a network card, has its own queue.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a print shop with one printer. Jobs sent to the printer wait in its queue, separate from the queue of people at the counter."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When a process requests I/O, its request goes to the device driver and its PCB joins the device’s queue. The device works on one request (or a few) at a time. When a request finishes, the device raises an interrupt, and the kernel moves that process back to the ready queue."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "EDITOR does 1 tick of CPU, then 3 ticks of disk I/O, three times over.",
          "**I/O request:** after its 1-tick burst, EDITOR joins the disk queue.",
          "**Overlap:** while the disk works for EDITOR, BATCH uses the CPU, so the CPU and the disk are busy at the same time.",
          "**Interrupt:** after 3 ticks the disk finishes, and EDITOR is ready again for its next short burst."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, each block device has request queues (blk-mq, one per CPU or hardware queue), and iostat shows how full they are. On **Windows**, I/O requests (IRPs) are queued by each driver, and Resource Monitor’s Disk tab shows the disk queue length."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the CPU Scheduling lab with the **I/O-bound vs CPU-bound** workload. Watch EDITOR and WEB leave the CPU for the disk queue after each short burst, while BATCH keeps using the CPU."
        ]
      }
    ],
    "summary": [
      "Each device has a queue of processes waiting for it; its interrupt sends them back to the ready queue."
    ]
  },
  {
    "topicId": "m03-process-scheduling",
    "intro": "Process scheduling decides which process uses the CPU and when. A queueing diagram shows the whole picture: processes enter the ready queue, run on the CPU, and leave it to wait for I/O, for a time slice to end, for a child, or for an interrupt, before coming back.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a busy doctor’s surgery. Patients wait, see the doctor, may be sent for an X-ray or a test, and come back to the waiting room before seeing the doctor again, until they go home."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "In the queueing diagram, rectangles are queues and circles are resources. A process in the ready queue is dispatched to the CPU. From the CPU it can: make an I/O request and join a device queue; use up its time slice and go back to the ready queue; create a child and wait for it; or wait for an interrupt. Each path ends in the ready queue again, until the process exits."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "BATCH needs 9 ticks of CPU; EDITOR and WEB alternate short CPU bursts with disk I/O. The time slice is 3.",
          "**Time slice:** BATCH runs 3 ticks, then goes back to the ready queue.",
          "**I/O:** EDITOR and WEB leave the CPU for the disk queue after their short bursts.",
          "**Return:** every path leads back to the ready queue, until each process has done all its work and exits."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Both **Linux** and **Windows** follow this picture with many CPUs and many queues. On Linux, perf sched and the CPU Scheduling lab’s recorded trace show real dispatches and wake-ups; on Windows, Windows Performance Analyzer shows the same from ETW events."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the CPU Scheduling lab with the **I/O-bound vs CPU-bound** workload. Watch EDITOR and WEB leave the CPU for the disk queue after each short burst, while BATCH keeps using the CPU."
        ]
      }
    ],
    "summary": [
      "Processes cycle between the ready queue, the CPU and the wait queues until they exit."
    ]
  },
  {
    "topicId": "m03-long-term-scheduler",
    "intro": "The long-term scheduler (job scheduler) decides which new jobs are admitted into memory to become processes. It controls the degree of multiprogramming: how many processes are in memory at once.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a nightclub doorman. He decides how many people come in, so the club is busy but not dangerously full, and tries to let in a good mix of people."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "It runs rarely, only when a job arrives or one finishes. It tries to keep a good mix: **I/O-bound** processes, which spend most of their time waiting for I/O, and **CPU-bound** processes, which compute for long periods. With only I/O-bound jobs the CPU sits idle; with only CPU-bound jobs the devices sit idle."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Processes A and B arrive in the New state.",
          "**Admit:** the long-term scheduler admits A and B: they move to Ready and get memory.",
          "**Later:** if the system were full, a new job would stay in New until another process exits.",
          "From Ready onward, the short-term scheduler takes over."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Interactive systems such as **Linux** and **Windows** have almost no long-term scheduler: every program you start is admitted immediately. Batch systems and job queues (Slurm on clusters, cron, Windows Task Scheduler) still decide when jobs start; Linux cgroups can limit how many processes a group may create."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Five-state model** scenario. Watch processes A and B move along the arrows of the state diagram, and read which scheduler or interrupt causes each move."
        ]
      }
    ],
    "summary": [
      "The long-term scheduler admits jobs into memory and controls how many processes are in memory."
    ]
  },
  {
    "topicId": "m03-short-term-scheduler",
    "intro": "The short-term scheduler (CPU scheduler) picks which ready process runs next on the CPU. It runs very often, every few milliseconds, so it must be very fast.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a referee who decides, every few seconds, which player gets the ball next. The decisions must be quick, or the game stops."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "It runs whenever the running process blocks, its time slice ends, a higher-priority process becomes ready, or a process exits. It chooses a process from the ready queue using the scheduling algorithm, and the dispatcher then performs the context switch. If it took 1 ms to decide and ran every 10 ms, it would waste 9% of the CPU."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Silberschatz Round Robin example, quantum 4: P1 needs 24, P2 needs 3, P3 needs 3.",
          "**Time 0:** the scheduler picks P1, which runs until its slice ends at 4.",
          "**Time 4:** it picks P2, which finishes at 7. **Time 7:** it picks P3, which finishes at 10.",
          "**Time 10:** only P1 is left; it runs to 30. The scheduler was called at 0, 4, 7, 10 and after every slice of P1."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** runs its scheduler (schedule()) on every block, wake-up and timer tick that needs it; the EEVDF scheduler (since kernel 6.6) picks the task with the earliest virtual deadline. **Windows** picks the highest-priority ready thread, with a quantum of about two clock ticks on desktops."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the CPU Scheduling lab with the **Round Robin (q = 4)** example. Each new block in the Gantt chart is one decision of the short-term scheduler."
        ]
      }
    ],
    "summary": [
      "The short-term scheduler picks the next process to run, many times a second, so it must be fast."
    ]
  },
  {
    "topicId": "m03-medium-term-scheduler",
    "intro": "The medium-term scheduler swaps processes out of memory to disk and back in again. It reduces the degree of multiprogramming when memory is short and is responsible for the suspended states.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a library with few desks. When it is crowded, the librarian asks someone who is waiting for a book to step out, keeping their place on a list, and invites them back when there is room."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When memory is overcommitted, it chooses a process, often a blocked one or one with low priority, and writes its memory to the swap area: the process becomes suspended. Later, when memory is free again, it swaps the process back in. This is why the seven-state model has Blocked/Suspend and Ready/Suspend."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A and B are admitted; A runs and reads the disk, so A is Blocked.",
          "**Swap out:** memory is needed, so the medium-term scheduler moves A to disk: Blocked/Suspend.",
          "**B runs** while A is out of memory.",
          "**Disk interrupt:** A’s I/O is done, but A is still on disk, so it becomes Ready/Suspend, not Ready.",
          "**Swap in:** A is brought back into memory (Ready). After B exits, A runs and exits."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Modern **Linux** and **Windows** do not swap whole processes; they page out individual pages. On Linux, kswapd reclaims pages and the OOM killer ends a process if memory runs out entirely. On Windows, the memory manager trims working sets, and the system can swap out whole suspended UWP apps."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Seven-state model (suspension)** scenario. Watch A leave memory while it waits for the disk, become Ready/Suspend when the disk finishes, and come back before it runs."
        ]
      }
    ],
    "summary": [
      "The medium-term scheduler swaps processes out and in to balance memory, creating the suspended states."
    ]
  },
  {
    "topicId": "m03-context-switching",
    "intro": "A context switch is when the CPU stops running one process and starts running another. The kernel saves the old process’s registers and state into its PCB and loads the new process’s saved state from its PCB.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a teacher marking two students’ exams. Before switching, they put a bookmark in the first exam and write down the score so far; then they pick up the second exam at its bookmark. The bookmark and notes are the saved context."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "A switch starts with an interrupt or a system call, so the CPU is in kernel mode. The kernel: saves the program counter, the general registers and the stack pointer into the current PCB; runs the scheduler to choose the next process; loads that process’s page-table register (CR3 on x86), so its address space is active; restores its registers; and returns to user mode at its saved program counter.",
          "A switch is pure overhead: no useful work is done, and the new process starts with a cold cache and TLB."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Process A is running when the timer interrupts.",
          "**Save:** the kernel stores A’s PC, registers and stack pointer in A’s PCB. A becomes Ready.",
          "**Schedule:** the scheduler chooses B.",
          "**Restore:** the kernel loads B’s page-table base into CR3, restores B’s registers from its PCB, and returns. B continues exactly where it stopped last time."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "A context switch takes about 1 to 5 microseconds on modern CPUs, plus the cost of cold caches. On **Linux**, vmstat’s cs column and pidstat -w show switches per second; on **Windows**, Performance Monitor’s Context Switches/sec counter and Process Explorer show them. Switching between threads of the same process skips the CR3 change."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the CPU Architecture lab’s **Context switch** scenario. Watch the registers go into A’s PCB, CR3 change, and B’s registers come back."
        ]
      }
    ],
    "summary": [
      "A context switch saves the old process’s state into its PCB and loads the new one’s."
    ]
  },
  {
    "topicId": "m03-process-hierarchy",
    "intro": "Processes form a tree: every process (except the first) is created by a parent, and can create children of its own. The first process, init or systemd on Linux, is the root.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a family tree. Each person has one parent in the tree and may have several children, and you can follow the lines all the way back to the first ancestor."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When a process creates another, the new one is its child and records its parent’s ID. A shell is the parent of the commands you run; a server can be the parent of worker processes. On Unix, if a parent exits first, its children are adopted by init. The tree lets the OS deliver signals to a whole group and lets parents collect their children’s exit status."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "bash (PID 100) runs a program that calls fork() twice.",
          "**First fork:** bash creates child 101. Now 2 processes.",
          "**Second fork:** both 100 and 101 run the second fork: 100 creates 102, and 101 creates 103.",
          "**Tree:** systemd (1) → bash (100) → children 101 and 102; 101 → its own child 103. Four processes in total."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, pstree or ps --forest draws the tree, rooted at systemd (PID 1). On **Windows**, each process records its parent’s ID, but there is no enforced tree and no adoption; Process Explorer draws the tree from those IDs."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **fork(); fork();** scenario. Watch the process tree grow from one bash to four processes."
        ]
      }
    ],
    "summary": [
      "Processes form a parent-child tree rooted at the first process (init/systemd on Linux)."
    ]
  },
  {
    "topicId": "m03-parent-child",
    "intro": "When a parent process creates a child, the OS decides how they share resources and how they run. The child may share all, some or none of the parent’s resources; the parent may continue at the same time or wait for the child to finish.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a parent and a teenager. The teenager may share the family car or have their own (resources). The parent may go on with their day or wait at home until the teenager is back (execution)."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "**Address space:** the child is either a duplicate of the parent (Unix fork) or loads a new program (Windows CreateProcess, or fork followed by exec). **Execution:** the parent continues concurrently, or waits until the child terminates (wait). **Resources:** open files are usually inherited, so parent and child can share them."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "bash forks a child to run a command.",
          "**Duplicate:** right after fork, the child is a copy of bash, with the same open files (its terminal).",
          "**New program:** the child calls exec and becomes ls; it keeps the open files, so ls prints to the same terminal.",
          "**Wait:** bash calls wait and sleeps until ls exits. With “ls &”, bash would not wait and both would run concurrently."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, fork() uses copy-on-write, so the duplicate costs almost nothing until a page is written; vfork() and posix_spawn() avoid even that. On **Windows**, CreateProcess always starts a new program; handle inheritance (bInheritHandles) decides which open handles the child gets."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **fork(); fork();** scenario. Then compare **fork → exec → wait**, where the parent waits for its child."
        ]
      }
    ],
    "summary": [
      "Parent and child may share resources; the parent can run alongside the child or wait for it."
    ]
  },
  {
    "topicId": "m03-fork-exec",
    "intro": "On Unix, a new program is started in two steps: fork() makes a copy of the calling process, and exec() replaces the copy’s program with a new one. The parent then usually calls wait() to collect the child’s exit status.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of photocopying a form (fork), then crossing everything out and writing completely new content on the copy (exec). The original form is unchanged, and you wait for the copy to come back filled in (wait)."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "fork() returns twice: in the parent it returns the child’s PID, in the child it returns 0, so the same code can take different paths. exec() loads a new program into the child’s address space; if it succeeds, it never returns. wait() blocks the parent until a child exits and gives it the exit status.",
          "Each fork() doubles the number of processes that execute the code after it: n forks in a row create 2ⁿ processes."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "bash (PID 100) runs ls.",
          "**fork:** bash creates child 101, a copy of bash. In bash fork returns 101; in the child it returns 0.",
          "**wait:** bash calls wait() and blocks.",
          "**exec:** the child calls execlp(\"ls\"); PID 101 now runs ls.",
          "**exit:** ls finishes with exit(0); bash wakes up with status 0 and prints the next prompt."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "This is exactly how every **Linux** shell runs commands; strace -f bash -c ls shows the clone, execve and wait4 system calls. **Windows** has no fork; CreateProcess does creation and loading at once, and WaitForSingleObject waits."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **fork → exec → wait** scenario. Watch bash (PID 100) fork child 101, the child become ls, and bash wake up when ls exits."
        ]
      }
    ],
    "summary": [
      "fork() copies the process, exec() loads a new program into the copy, wait() collects its exit status."
    ]
  },
  {
    "topicId": "m03-zombie",
    "intro": "A zombie process is a process that has finished but whose parent has not yet called wait(). Its memory is freed, but its entry in the process table remains, holding its exit status.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a guest who has checked out of a hotel, but whose name stays on the board until the manager signs the checkout form. The room is free, but the record remains."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When a process exits, the kernel frees almost everything but keeps a small record (PID, exit status, CPU time) so the parent can read it with wait(). Until then the process is a zombie. Once the parent calls wait(), the record is removed (the zombie is reaped). If the parent never calls wait() and keeps running, zombies pile up and use process IDs."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "bash (PID 100) forks child 101 and then sleeps for 5 seconds.",
          "**Child exits** early with exit(3).",
          "**Zombie:** 101 is now a zombie: ps shows it as <defunct>, holding exit status 3.",
          "**Reap:** bash wakes up and calls wait(&status). It gets 3, and the zombie disappears."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, ps shows zombies with state Z and the word <defunct>; killing a zombie does nothing, because it is already dead: its parent must call wait, or the parent must exit so init adopts and reaps it. On **Windows**, a finished process object stays as long as any handle to it is open, a similar idea."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Zombie process** scenario. Watch child 101 turn into a zombie and disappear when bash calls wait()."
        ]
      }
    ],
    "summary": [
      "A zombie has exited but waits for its parent to call wait() and collect its exit status."
    ]
  },
  {
    "topicId": "m03-orphan",
    "intro": "An orphan process is a child whose parent has exited while the child is still running. On Unix, the orphan is adopted by init (PID 1), which will collect its exit status when it finishes.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a child whose parent has moved away. A guardian, the town’s orphanage, takes responsibility, so someone is still there to sign the papers when the child leaves."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When a parent exits, the kernel re-parents each of its living children to init (systemd), or to a designated “subreaper” process. The orphan keeps running normally. When it later exits, init calls wait() and reaps it, so orphans never stay zombies for long. An orphan is still running; a zombie has already finished."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "bash (PID 100) forks child 101 and then exits at once.",
          "**Orphan:** 101 is still running, but its parent is gone.",
          "**Adoption:** the kernel makes systemd (PID 1) the parent of 101.",
          "**Exit:** when 101 finishes, systemd reaps it, so no zombie is left behind."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, daemons are often made orphans on purpose (fork, then the parent exits), and nohup or setsid keeps a process running after its terminal closes. Linux also lets a process become a child subreaper with prctl(PR_SET_CHILD_SUBREAPER). **Windows** does not re-parent: the child keeps the old parent’s PID as a number."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Orphan process** scenario. Watch child 101’s parent change to systemd when bash exits."
        ]
      }
    ],
    "summary": [
      "An orphan’s parent has exited; init adopts it and reaps it later."
    ]
  },
  {
    "topicId": "m03-ipc",
    "intro": "Inter-process communication (IPC) lets cooperating processes exchange data and coordinate. There are two basic models: shared memory, where processes read and write a common region, and message passing, where the kernel carries messages between them.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of two colleagues sharing information. They can both write on a shared whiteboard (shared memory), or send each other notes through the office post (message passing)."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Processes have separate address spaces, so they cannot see each other’s variables. With **shared memory**, the kernel maps the same physical pages into both; after that, exchanging data is just loads and stores, very fast, but the processes must synchronise themselves. With **message passing**, every send and receive is a system call; it is slower, but simpler and works across machines."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "P sends three messages to Q through a kernel queue that holds up to 3.",
          "**Q receives first:** the queue is empty, so Q blocks.",
          "**P sends m1:** the kernel hands m1 to Q, which wakes up.",
          "**P sends m2 and m3:** they wait in the queue. Q receives m2, then m3, in order."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** offers pipes, FIFOs, UNIX domain sockets, POSIX message queues, shared memory (shm_open, mmap), signals and D-Bus. **Windows** offers anonymous and named pipes, file mappings for shared memory, mailslots, ALPC (used inside the system) and COM."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Message passing** scenario. Then try **Shared memory** and compare: no kernel call per item there."
        ]
      }
    ],
    "summary": [
      "IPC lets processes exchange data, through shared memory or through kernel-carried messages."
    ]
  },
  {
    "topicId": "m03-shared-memory",
    "intro": "Shared memory is an IPC method where the kernel maps the same region of physical memory into the address spaces of several processes. They then exchange data with ordinary reads and writes.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a shared notebook left on a table between two offices. Anyone can write in it or read it directly, without asking the post room, but they must agree on rules so they do not write over each other."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "One process creates the region and the others attach to it. After that, the kernel is not involved: a store by one process is immediately visible to the others through the same physical frames. That makes shared memory the fastest IPC, but the processes must synchronise themselves, for example with semaphores, to avoid race conditions."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A producer and a consumer share a buffer.",
          "**Producer** writes item1 into buffer[0], a normal store into the shared page.",
          "**Consumer** reads buffer[0] and gets item1, with no system call.",
          "**Then** item2 goes into buffer[1] and is read the same way. Without synchronisation, the consumer could read a slot before it was written."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, shm_open with mmap (or the older shmget and shmat) creates shared memory; files appear in /dev/shm. On **Windows**, CreateFileMapping and MapViewOfFile create and map a named shared section."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Shared memory** scenario. Watch the producer and consumer use the same cells with no kernel call per item."
        ]
      }
    ],
    "summary": [
      "Shared memory maps the same frames into several processes; it is fast but needs synchronisation."
    ]
  },
  {
    "topicId": "m03-message-passing",
    "intro": "Message passing is an IPC method where processes exchange messages with send() and receive() system calls, and the kernel carries the messages. Communication can be direct or through a mailbox, blocking or non-blocking, and buffered or not.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of sending letters. You can write directly to a person or to a shared post-office box. You can wait at the post office until a reply comes (blocking) or check your box now and then (non-blocking). The box can hold only so many letters."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "**Naming:** direct (send to process Q) or indirect (send to mailbox M). **Synchronisation:** a blocking send waits until the message is received or queued; a blocking receive waits until a message arrives; non-blocking calls return at once. **Buffering:** the queue can have zero capacity (the sender waits for the receiver), a bounded capacity (the sender waits when it is full) or, in theory, unbounded capacity."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "P sends m1, m2 and m3 to Q; the queue holds 3.",
          "**Q calls receive** first: the queue is empty, so Q blocks.",
          "**P sends m1:** the kernel delivers it straight to the waiting Q.",
          "**P sends m2 and m3:** both are queued. Q’s next two receives return m2 and m3 at once, in order."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, POSIX message queues (mq_send, mq_receive), System V queues and sockets carry messages; D-Bus is the desktop’s message bus. On **Windows**, ALPC carries messages between system components and window messages (PostMessage, GetMessage) between GUI threads."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Message passing** scenario. Watch Q block on the empty queue and the messages arrive in order."
        ]
      }
    ],
    "summary": [
      "Message passing uses kernel send and receive calls; they can block, and the queue can be bounded."
    ]
  },
  {
    "topicId": "m03-pipes",
    "intro": "A pipe is a one-way stream of bytes between two related processes, kept in a buffer inside the kernel. One process writes into one end, the other reads from the other end.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a pipe in a wall between two rooms. You push messages in on one side, and they come out in the same order on the other side. If the pipe is full you must wait; if it is empty the other person must wait."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "pipe() creates the kernel buffer and two file descriptors: fd[0] to read and fd[1] to write. After fork(), the child inherits both, and each side closes the end it does not use. A read on an empty pipe blocks; a write on a full pipe blocks; once every write end is closed, read returns 0 (end of file)."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A pipe holds 8 bytes in the lab. The child reads first.",
          "**read(4):** the pipe is empty, so the child blocks.",
          "**write(\"hello\"):** 5 bytes go in; the child wakes up with “hell”, and “o” stays in the pipe.",
          "**write(\"world!!\"):** 7 bytes fill the pipe to 8. **write(\"MORE\")** must wait: the pipe is full.",
          "**read(8)** returns “oworld!!”, which lets MORE in. After the parent closes its end, the child reads “MORE”, and then read returns 0."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, a pipe holds 64 KiB by default (adjustable with fcntl F_SETPIPE_SZ); the shell’s | operator creates one, as in ls | wc -l. On **Windows**, CreatePipe makes an anonymous pipe; the child inherits a handle, and reading after the writer closes fails with ERROR_BROKEN_PIPE."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Pipe** scenario. Watch the bytes fill the 8-byte kernel buffer, the writer block when it is full, and read return 0 at the end."
        ]
      }
    ],
    "summary": [
      "A pipe is a one-way kernel byte stream; reads block when empty, writes block when full."
    ]
  },
  {
    "topicId": "m03-named-pipes",
    "intro": "A named pipe (FIFO) is a pipe with a name in the file system. Because it has a name, unrelated processes can open it and communicate, not only a parent and its child.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a public letterbox with an address on it. Anyone who knows the address can post into it, and the owner collects from it, even if they have never met."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "mkfifo() creates a special file. One process opens it for writing and another for reading; the open calls wait until both ends are present. The data still goes through a kernel buffer, never to the disk. It behaves like an anonymous pipe: one way, in order, blocking when empty or full."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A writer and a reader use /tmp/demo.",
          "**mkfifo:** the writer creates /tmp/demo, a FIFO file.",
          "**open:** the writer opens it for writing, the reader for reading.",
          "**write(\"ping\"):** 4 bytes go into the kernel buffer; the reader’s read returns “ping”.",
          "**close:** the writer closes it; the reader’s next read returns 0 (end of file)."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, mkfifo creates FIFOs; ls -l shows them with type p. On **Windows**, named pipes live in a special namespace (\\\\.\\pipe\\name), are created with CreateNamedPipe and can be two-way and even work across the network."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Named pipe (FIFO)** scenario. Watch “ping” travel through the kernel buffer between two unrelated processes."
        ]
      }
    ],
    "summary": [
      "A named pipe has a file-system name, so unrelated processes can use it like a pipe."
    ]
  },
  {
    "topicId": "m03-signals",
    "intro": "A signal is a small asynchronous notification sent to a process, such as “terminate”, “stop” or “a child has exited”. The process can catch it with a handler, ignore it, or let the default action happen.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a tap on the shoulder. You can turn round and deal with it (catch), pretend you did not notice (ignore), or, for some taps, you have no choice, like a fire alarm (SIGKILL)."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "A signal is sent by another process (kill()), by the kernel (for example SIGSEGV on a bad memory access), or by the terminal (Ctrl+C sends SIGINT). It is delivered when the target next returns from the kernel. For each signal the process chooses: run a handler, ignore it, or take the default action (often terminate). SIGKILL and SIGSTOP can never be caught or ignored."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A sender sends three signals to a target.",
          "**SIGUSR1:** the target has a handler, so on_usr1 runs and the target continues.",
          "**SIGTERM:** the target ignores it, so nothing happens.",
          "**SIGKILL:** the target tried to install a handler, but the call failed (EINVAL). SIGKILL terminates it at once."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, kill -l lists the signals; kill <pid> sends SIGTERM and kill -9 sends SIGKILL; sigaction installs handlers. **Windows** has no signals between processes: Ctrl+C becomes a console control event, and TerminateProcess ends a process without any chance to react, much like SIGKILL."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Signals** scenario. Watch the three signals get caught, ignored, and finally the uncatchable SIGKILL end the target."
        ]
      }
    ],
    "summary": [
      "A signal is an asynchronous notification; a process catches it, ignores it or takes the default action."
    ]
  },
  {
    "topicId": "m03-sockets",
    "intro": "A socket is an endpoint for communication. Two sockets connected together form a two-way channel between processes, on the same machine (UNIX domain sockets) or across a network (TCP/IP).",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of two telephones connected by a line. Each person can talk and listen at the same time, and it works whether they are in the same building or on different continents."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "A server creates a socket, binds it to an address, listens and accepts connections; a client creates a socket and connects to that address. Then both read and write. Each connection has one kernel buffer in each direction, so data can flow both ways at once (full duplex). socketpair() creates an already-connected pair for related processes."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A client and a server share a socketpair.",
          "**Client writes** “GET /” into its socket.",
          "**Server reads** “GET /” from its end.",
          "**Server writes** “200 OK” back, through the buffer for the other direction.",
          "**Client reads** “200 OK”. Both directions worked independently."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, ss -x lists UNIX sockets and ss -t lists TCP connections; many system services talk over UNIX sockets in /run. On **Windows**, Winsock provides TCP/IP sockets, and AF_UNIX sockets are supported since Windows 10; netstat -an lists connections."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **UNIX domain socket** scenario. Watch the two kernel buffers carry data in opposite directions."
        ]
      }
    ],
    "summary": [
      "A socket is a two-way communication endpoint, for local or network IPC."
    ]
  },
]);
