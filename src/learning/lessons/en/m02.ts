import { collect } from './build';
import type { Lesson } from '../lesson.types';

/** Module 2, Computer System Architecture. Simple English; every topic says what its lab shows. */
export const m02 = collect(<Lesson[]>[
  {
    "topicId": "m02-hardware-organization",
    "intro": "A computer is a few main parts joined by wires called buses: the CPU, which runs instructions; main memory (RAM), which holds programs and data while they run; storage, which keeps files when the power is off; and input/output devices such as the keyboard, the screen and the network card.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a restaurant kitchen. The chef is the CPU: the only one who actually cooks. The counter next to the chef is RAM: small, but everything on it is within reach. The storeroom is the disk: big, but slow to reach. The waiters who bring orders in and plates out are the input and output devices. The corridors between them are the buses.",
          "The operating system is the manager of this kitchen. To understand what it does, you first need to know the parts it manages and how they are connected."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The CPU sits on the motherboard. RAM modules plug in right next to it and talk to it over the memory bus. Other devices, like the SSD, the graphics card and the network card, connect through PCIe links. Slower devices, like USB keyboards, connect through the chipset.",
          "A program file lives on the SSD. To run it, the operating system copies its code and data into RAM. The CPU then fetches the instructions one by one from RAM, through its caches, and executes them. When the program needs a device, for example to read a file, the CPU sends commands to that device’s controller. The device answers later with an interrupt."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "You double-click a photo viewer.",
          "**Storage to RAM.** The operating system reads the program file from the SSD and places its code in RAM.",
          "**RAM to CPU.** The CPU fetches the first instruction from RAM over the memory bus and starts running the program.",
          "**Devices.** The program asks to open a photo. The operating system tells the SSD controller to read it, the SSD copies the data into RAM by DMA, and it raises an interrupt when it is done. The CPU then sends the picture to the graphics card, which shows it on the screen."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, the command lspci lists the PCIe devices, lsusb the USB devices, and lscpu the CPU. On **Windows**, Device Manager shows the same tree of devices, and Task Manager under Performance shows the CPU, memory, disks and network."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **CPU Architecture** lab in the 3D machine view. You see the motherboard with the CPU socket and the RAM, and above them the enlarged CPU die. Press **Play** and watch the first instruction travel from RAM through the caches into the CPU."
        ]
      }
    ],
    "summary": [
      "A computer is the CPU, RAM, storage and I/O devices joined by buses. The operating system manages all of them."
    ]
  },
  {
    "topicId": "m02-cpu-architecture",
    "intro": "The CPU (central processing unit) is the part of the computer that runs instructions. Inside it are a control unit that decides what to do, an arithmetic logic unit (ALU) that calculates, registers that hold the values it is working on, and caches that keep a fast copy of nearby memory.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a calculator operator in an office. A list of instructions comes in: “take the number in box 20, add the number in box 21, multiply by the number in box 22, write the answer in box 23”. The operator reads one instruction, does it, then reads the next. The CPU works the same way, billions of times per second.",
          "Everything a program does, from adding two numbers to drawing a window, is in the end a long list of these small instructions."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The control unit reads the next instruction, decodes it and sends signals to the other parts. The registers hold the values being used. The ALU does the arithmetic and comparisons. The caches hold copies of recently used memory, so most reads do not have to wait for RAM.",
          "Special registers keep the CPU on track: the program counter (PC) holds the address of the next instruction, the instruction register (IR) holds the current one, and the flags record facts about the last result, such as whether it was zero."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The lab program computes (a + b) × c with a = 7, b = 5 and c = 3, stored in memory words 20, 21 and 22.",
          "**LOAD R1, [20]** brings 7 into register R1. **LOAD R2, [21]** brings 5 into R2.",
          "**ADD R1, R2**: the ALU adds 7 + 5 = 12 and R1 becomes 12.",
          "**LOAD R3, [22]** brings 3 into R3. **MUL R1, R3**: the ALU computes 12 × 3 = 36.",
          "**STORE R1, [23]** writes 36 back to memory word 23. **HLT** ends the program. Seven instructions, each one fetched, decoded and executed by the CPU."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Real CPUs, such as the x86-64 chips from Intel and AMD and the ARM chips in phones and newer laptops, contain all of these parts, many times over: several cores, each with its own control logic, several ALUs, and three levels of cache. **Linux** and **Windows** run on both kinds. The operating system never changes how the CPU works inside; it decides which program’s instructions the CPU runs next."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **CPU Architecture** lab with this program. Press **Play** and follow each instruction through fetch, decode, execute, memory and write-back. Click any part to see what it does."
        ]
      }
    ],
    "summary": [
      "The CPU runs instructions one after another, using its control unit, ALU, registers and caches."
    ]
  },
  {
    "topicId": "m02-cpu-cores",
    "intro": "A core is a complete processing unit inside the CPU, with its own control unit, ALU, registers and small caches. A CPU with 8 cores can run 8 instruction streams, for example 8 threads, at the same moment.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a supermarket. One cash desk can serve only one customer at a time. A supermarket with 4 cash desks serves 4 customers at once. Each desk works on its own, but they share the same shop, shelves and storeroom.",
          "Cores are the cash desks. They share the RAM and the large L3 cache, but each one runs its own instructions."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each core fetches and executes instructions independently. Each has private L1 and L2 caches; all cores share the L3 cache and the memory controller. Because each core keeps its own copy of recently used data, the hardware must keep these copies consistent: this is cache coherence.",
          "The operating system’s scheduler decides which thread runs on which core. More cores help only when there are several threads ready to run."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Three cores all use the same variable x, which starts at 10.",
          "**Core 0 reads x.** It loads x into its own L1 cache.",
          "**Core 1 reads x.** Now two caches hold the value 10.",
          "**Core 1 writes x = 15.** Its copy changes. The hardware invalidates core 0’s copy, so core 0 cannot read the old value 10 by mistake.",
          "**Core 0 reads x again.** Its copy is invalid, so it fetches the new value 15. Three cores worked on the same data, and every one of them saw the correct value."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, nproc shows the number of logical CPUs, and lscpu shows cores, threads per core and caches. On **Windows**, Task Manager under Performance shows “Cores” and “Logical processors”. With hyper-threading, each core appears as two logical CPUs."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Multicore** scenario in the CPU Architecture lab: three cores with their private L1 caches, the shared bus and the shared L3. Press **Play** and watch the copies of x change state."
        ]
      }
    ],
    "summary": [
      "A core is a complete CPU inside the chip. Several cores run several instruction streams at once, sharing RAM and the L3 cache."
    ]
  },
  {
    "topicId": "m02-registers",
    "intro": "Registers are tiny storage places inside the CPU. They are the fastest memory in the computer: the CPU can read a register in a fraction of a nanosecond. Every calculation takes its inputs from registers and puts its result in a register.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of doing a sum on paper. The numbers you are working on right now are the few you keep in your head. Everything else is written in a notebook. Looking in your head is instant; finding a page in the notebook takes time.",
          "Registers are the numbers in the CPU’s head. RAM is the notebook."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "There are two kinds of registers. General-purpose registers (R0 to R3 in the lab) hold the data a program works on. Special registers control the CPU: the PC (address of the next instruction), the IR (the current instruction), the MAR and MDR (the address and the data of a memory access), the SP (top of the stack) and the FLAGS (facts about the last result).",
          "Because there are only a few registers, a program keeps most of its data in RAM and loads values into registers when it needs them."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The lab program LOAD R1, [20] reads memory word 20.",
          "**The address.** The value 20 is put into the MAR, the register that holds the memory address.",
          "**The data.** Memory returns the value 7, which arrives in the MDR, the register that holds memory data.",
          "**The destination.** The 7 is copied from the MDR into R1. Now R1 = 7, and the ALU can use it in the next instruction."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "x86-64 CPUs have 16 general-purpose 64-bit registers (RAX, RBX … R15), the instruction pointer RIP (the PC) and the stack pointer RSP. ARM64 CPUs have 31 general-purpose registers (X0 to X30). When **Linux** or **Windows** switches from one thread to another, it saves all these registers in the old thread’s kernel record and loads the new thread’s registers."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **CPU Architecture** lab. The register panel on the right shows every register’s value, and the registers used in each step are highlighted. Click a register in the diagram to read what it does."
        ]
      }
    ],
    "summary": [
      "Registers are the CPU’s own tiny, fastest memory. Calculations use registers; data waits in RAM."
    ]
  },
  {
    "topicId": "m02-program-counter",
    "intro": "The program counter (PC) is a register that holds the address of the next instruction to run. The CPU uses it to know where it is in the program.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a bookmark in a recipe book. The bookmark shows which step you are on. After each step you move it to the next line. If the recipe says “go back to step 2”, you move the bookmark back to step 2.",
          "Without the program counter, the CPU would not know which instruction comes next."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "At the start of each instruction, the CPU sends the PC’s value to memory to fetch the instruction there. Then the PC is increased by one, so it points to the next instruction.",
          "A jump instruction changes this order: it writes a new address into the PC. A conditional jump writes the new address only if its condition is true; otherwise the PC simply moves on."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The lab’s loop adds 4 + 3 + 2 + 1. Instruction 2 is ADD R1, R2, instruction 3 is SUB R2, #1, instruction 4 is CMP R2, #0 and instruction 5 is JNZ 2.",
          "**First time through.** After CMP, R2 = 3, which is not zero. JNZ (“jump if not zero”) puts 2 into the PC, so the next fetch is instruction 2 again.",
          "**Last time.** After CMP, R2 = 0. The zero flag is set, so JNZ does not jump. The PC just becomes 6, and the program continues with STORE R1, [24].",
          "The program counter went 2, 3, 4, 5, then back to 2, three times, and finally on to 6."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On x86-64 the program counter is called RIP (instruction pointer); on ARM it is PC. When a program crashes, **Linux** and **Windows** report the value of this register, so a developer can see exactly which instruction caused the error."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **loop** program in the CPU Architecture lab. Press **Play** and watch the PC tile: it increases after every fetch, and jumps back to 2 when JNZ is taken."
        ]
      }
    ],
    "summary": [
      "The program counter holds the address of the next instruction. It moves forward by one, or jumps to a new address."
    ]
  },
  {
    "topicId": "m02-instruction-register",
    "intro": "The instruction register (IR) holds the instruction the CPU is executing right now. After an instruction is fetched from memory, it is kept in the IR so the control unit can decode it.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a worker who takes one order card from the pile and clips it to the board in front of them. While they work, the card stays on the board, so they can look at it. When they finish, they take the next card.",
          "The IR is that board."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "During fetch, the instruction comes from memory into the MDR and is then copied into the IR. During decode, the control unit reads the IR: which operation is it, which registers does it use, does it need memory? The IR keeps the instruction until the next fetch replaces it."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The first instruction of the lab program is LOAD R1, [20].",
          "**Fetch.** The PC (0) goes to the MAR. Memory returns the instruction, which goes into the MDR and then into the IR. Now IR = “LOAD R1, [20]”.",
          "**Decode.** The control unit reads the IR and sees the operation LOAD, the destination R1 and the address 20. It knows that this instruction needs a memory read.",
          "The IR still holds “LOAD R1, [20]” until the next instruction is fetched."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Modern x86 CPUs do not keep one simple IR. They fetch several bytes at a time into a buffer and decode several instructions in parallel into micro-ops. The idea is the same: an instruction must be held while it is decoded. **Linux** and **Windows** never see this register directly."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **CPU Architecture** lab at the decode step. The IR tile shows the instruction, and the arrow goes from the IR to the control unit."
        ]
      }
    ],
    "summary": [
      "The instruction register holds the current instruction so the control unit can decode it."
    ]
  },
  {
    "topicId": "m02-stack-pointer",
    "intro": "The stack pointer (SP) is a register that holds the address of the top of the stack. The stack is a part of memory where a program keeps return addresses and local data. When something is pushed, the SP moves down; when it is popped, the SP moves back up.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a pile of plates. You always put a new plate on top and take the top plate first. You only need to remember where the top of the pile is.",
          "The stack pointer remembers where the top of the pile is."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "A PUSH instruction moves the SP down by one and writes a value at that address. A POP instruction reads the value at the SP and moves the SP up by one. Function calls push the return address; returns pop it.",
          "The kernel has its own stack. When an interrupt or a system call happens, the CPU switches to the kernel stack and saves the program’s PC and flags there, so it can return later."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "In the lab’s timer program, the user stack pointer is 32 when the timer interrupt arrives.",
          "**Interrupt entry.** The CPU switches to the kernel stack (top at 64). It pushes the return address: SP = 63. Then the flags: SP = 62. Then the old user stack pointer, 32: SP = 61.",
          "**IRET.** At the end of the interrupt routine, IRET pops these three values back: the user SP becomes 32 again, the flags are restored, and the PC returns to the interrupted instruction."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On x86-64 the stack pointer is RSP; on ARM64 it is SP, and there is a separate one for each privilege level. **Linux** gives every thread its own kernel stack (16 KB on x86-64). **Windows** does the same; each thread has its own user stack and kernel stack."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **timer interrupt** program. Watch the SP tile change from 32 to 61 when the interrupt enters the kernel, and back to 32 after IRET. The red memory cells show what was pushed."
        ]
      }
    ],
    "summary": [
      "The stack pointer marks the top of the stack. The CPU uses the stack to save where to return after calls, interrupts and system calls."
    ]
  },
  {
    "topicId": "m02-gp-registers",
    "intro": "General-purpose registers are the registers a program uses for its own data: numbers, addresses and intermediate results. In the lab they are R0, R1, R2 and R3.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of the few pots on a cooker. You cook with whatever ingredients are in the pots right now. When you need a new ingredient, you take it from the fridge and put it in a free pot; when a dish is ready, you move it to a plate.",
          "Registers are the pots; memory is the fridge."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Arithmetic instructions take their inputs from general-purpose registers and put the result back in one. LOAD copies a value from memory into a register, and STORE copies a register into memory.",
          "A compiler tries to keep the values a program uses most often in registers, because each memory access is much slower."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The lab computes (7 + 5) × 3.",
          "**Loading.** R1 = 7 and R2 = 5 are loaded from memory.",
          "**Calculating.** ADD R1, R2 makes R1 = 12. The value of R2 is still 5; only R1 changes.",
          "**More data.** R3 = 3 is loaded, and MUL R1, R3 makes R1 = 36.",
          "**Saving.** STORE R1, [23] copies 36 to memory. The registers are free for the next calculation."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "x86-64 has 16 general-purpose registers, ARM64 has 31. By convention some registers carry function arguments: on **Linux** x86-64, the first arguments go in RDI, RSI and RDX; on **Windows** x64 they go in RCX, RDX, R8 and R9. System calls also pass their number and arguments in registers."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **CPU Architecture** lab. The register panel shows R0 to R3; watch them change at each write-back step."
        ]
      }
    ],
    "summary": [
      "General-purpose registers hold a program’s working data. LOAD fills them from memory and STORE writes them back."
    ]
  },
  {
    "topicId": "m02-alu",
    "intro": "The ALU (Arithmetic Logic Unit) is the part of the CPU that calculates. It adds, subtracts, multiplies, divides, compares and does logical operations such as AND and OR. It also sets the flags that describe the result.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of the calculator on your desk. You type two numbers and an operation, and it shows the answer. It does not decide what to calculate; you do.",
          "The ALU is the CPU’s calculator. The control unit decides what it calculates."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The control unit sends the ALU two input values, usually from registers, and tells it which operation to perform. The ALU produces the result and sets the flags: Z if the result is zero, N if it is negative, C if there was a carry, V if the signed result overflowed.",
          "Some operations cannot produce a result. Dividing by zero is one of them: instead of a result, the CPU raises an exception."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "In the lab program the ALU works three times.",
          "**ADD R1, R2.** Inputs 7 and 5, operation add, result 12. Z = 0 because 12 is not zero.",
          "**MUL R1, R3.** Inputs 12 and 3, result 36.",
          "**In the loop program, CMP R2, #0** subtracts 0 from R2 only to set the flags. When R2 = 0 the result is zero, so Z = 1, and the next conditional jump reads that flag."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Real cores have several ALUs, so they can do several calculations in the same cycle, plus separate units for floating-point and vector (SIMD) arithmetic. The flags are called RFLAGS on x86 and NZCV on ARM. **Linux** and **Windows** save the flags with the other registers on every context switch."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **CPU Architecture** lab at an ALU step. The values travel from the registers into the ALU, and the result and the new flags come out."
        ]
      }
    ],
    "summary": [
      "The ALU calculates and compares, and sets flags that describe the result."
    ]
  },
  {
    "topicId": "m02-control-unit",
    "intro": "The control unit is the part of the CPU that directs everything. It reads each instruction, works out what it means, and sends the signals that make the registers, the ALU and memory do the right thing at the right time.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a conductor in front of an orchestra. The conductor plays no instrument, but tells each musician when to play. Without the conductor, every musician would play at random.",
          "The control unit is the CPU’s conductor."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "For every instruction, the control unit decodes the IR and then drives the steps: which register goes onto the internal bus, which operation the ALU performs, whether memory is read or written, and where the result goes.",
          "It also watches for events. An exception from the ALU or an interrupt request from the interrupt controller makes the control unit stop the normal sequence and start the kernel’s handler."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Take LOAD R1, [20] in the lab.",
          "**Decode.** The control unit reads LOAD in the IR and decides: this needs a memory read into R1.",
          "**Memory access.** It sends the address 20 to the MAR and starts a read. The value 7 arrives in the MDR.",
          "**Write-back.** It copies the MDR into R1.",
          "For ADD R1, R2 the same unit would instead send R1 and R2 to the ALU and choose “add”."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "In modern x86 CPUs the decoder turns each instruction into simpler micro-ops, and a scheduler sends them to execution units, sometimes out of program order. The control logic is spread over many units, but its job is the same. **Linux** and **Windows** rely on it to enter their handlers for interrupts, exceptions and system calls."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **CPU Architecture** lab at a decode step. The arrow from the IR to the control unit shows decoding; the next steps show the signals it sends."
        ]
      }
    ],
    "summary": [
      "The control unit decodes each instruction and directs the other parts of the CPU."
    ]
  },
  {
    "topicId": "m02-fetch-decode-execute",
    "intro": "The CPU runs every instruction in the same cycle of steps: fetch the instruction from memory, decode it, execute it, access memory if needed, and write the result back. Then it starts again with the next instruction.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of following a recipe. You read the next step (fetch), understand what it asks (decode), do it (execute), get an ingredient from the cupboard if needed (memory access), and put the result in a bowl (write-back). Then you read the next step.",
          "The CPU repeats this cycle billions of times per second."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "**Fetch:** the PC goes to the MAR, the instruction comes from memory into the MDR and the IR, and the PC is increased. **Decode:** the control unit reads the IR. **Execute:** the ALU calculates, or a jump changes the PC. **Memory:** a LOAD or STORE reads or writes memory through the MAR and MDR. **Write-back:** the result goes into a register.",
          "Between two instructions the CPU also checks for interrupt requests. This is why an interrupt never stops an instruction halfway."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Follow LOAD R1, [20], the first lab instruction.",
          "**Fetch.** PC = 0 goes to the MAR. The instruction misses in the L1 instruction cache, so its line comes from RAM. The instruction reaches the IR, and the PC becomes 1.",
          "**Decode.** The control unit sees a LOAD into R1 from address 20.",
          "**Memory.** 20 goes to the MAR. The L1 data cache misses, the value 7 comes from RAM into the MDR.",
          "**Write-back.** R1 = 7. Then the next fetch starts at PC = 1. That fetch hits in the cache, because it is in the same line."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Real CPUs overlap these steps for many instructions at once (pipelining), but each instruction still goes through them. **Linux** and **Windows** depend on the interrupt check between instructions: it is how the timer gives the CPU back to the kernel."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **CPU Architecture** lab. Every step is labelled Fetch, Decode, Execute, Memory access or Write back, and the event table lists all the transfers."
        ]
      }
    ],
    "summary": [
      "Every instruction is fetched, decoded, executed, given its memory access, and written back, then the next one starts."
    ]
  },
  {
    "topicId": "m02-machine-instructions",
    "intro": "Machine instructions are the simple commands a CPU understands directly: move a value, load from memory, store to memory, add, subtract, multiply, divide, compare and jump. Every program, in any language, is turned into these instructions before it runs.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a robot that only understands a few words: “take”, “put”, “add”, “compare”, “go back to step 3 if not done”. With these few words you can still describe any task, if you write enough steps.",
          "A compiler is the translator that turns a program into these simple words."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Instructions fall into groups. Data movement: MOV, LOAD, STORE, PUSH, POP. Arithmetic: ADD, SUB, MUL, DIV. Comparison: CMP, which sets the flags. Control flow: JMP (always jump) and conditional jumps such as JZ (jump if zero) and JNZ (jump if not zero). Special instructions, such as SYSCALL, switch to the kernel.",
          "Each instruction is stored in memory as a number (its encoding). The CPU fetches that number and decodes it."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The lab’s loop computes 4 + 3 + 2 + 1:",
          "**MOV R1, #0** and **MOV R2, #4** set up the sum and the counter.",
          "**ADD R1, R2** adds the counter to the sum. **SUB R2, #1** counts down. **CMP R2, #0** compares the counter with zero.",
          "**JNZ 2** jumps back while the counter is not zero. The loop runs 4 times, and **STORE R1, [24]** saves the result 10."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Intel and AMD CPUs use the x86-64 instruction set, with more than a thousand instructions; phones and Apple’s newer Macs use ARM64. **Linux** and **Windows** are compiled separately for each. On Linux, objdump -d shows the machine instructions of a program; on Windows, a debugger such as WinDbg shows the same."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **loop** program. The left panel shows the instructions; press **Play** and watch each one run, and see the PC jump back for JNZ."
        ]
      }
    ],
    "summary": [
      "Machine instructions are the simple commands the CPU runs: move, calculate, compare and jump."
    ]
  },
  {
    "topicId": "m02-pipelining",
    "intro": "Pipelining means the CPU works on several instructions at the same time, each in a different stage. While one instruction is being executed, the next one is being decoded and the one after that is being fetched.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a laundry with a washer, a dryer and a folding table. If you wait until one load is washed, dried and folded before you start the next, each load takes the full time. If you put load 2 in the washer as soon as load 1 moves to the dryer, all three machines work at once, and you finish much sooner.",
          "A pipelined CPU does the same with instructions: every stage is busy every cycle."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The classic pipeline has five stages: IF (fetch the instruction), ID (decode it and read registers), EX (use the ALU or resolve a branch), MEM (read or write data memory) and WB (write the result to a register). Each stage takes one clock cycle, and between the stages there are latches (pipeline registers) that pass the instruction along.",
          "Each instruction still needs five cycles, but a new one can finish every cycle. So n instructions take about n + 4 cycles instead of 5n. The cycles per instruction (CPI) get close to 1."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "Cycles ≈ number of instructions + (stages − 1)",
            "meaning": "Example: 3 instructions in a 5-stage pipeline: 3 + 4 = 7 cycles."
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Three independent instructions, A, B and C, go through the pipeline.",
          "**Cycle 1:** A is in IF. **Cycle 2:** A in ID, B in IF. **Cycle 3:** A in EX, B in ID, C in IF.",
          "**Cycles 4 to 7:** they move on one stage per cycle. A finishes in cycle 5, B in cycle 6 and C in cycle 7.",
          "Three instructions took 3 + 4 = 7 cycles. Without a pipeline they would take 3 × 5 = 15 cycles."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Modern x86 cores have pipelines of about 14 to 20 stages, and ARM cores have similar ones. The operating system does not control the pipeline. But a context switch or an interrupt empties it, and that is part of why switches cost time."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Data hazards and forwarding** scenario. Press **Play** and watch the instruction cards move one stage per cycle; the chart below fills in IF, ID, EX, MEM, WB for every instruction."
        ]
      }
    ],
    "summary": [
      "Pipelining overlaps the stages of several instructions, so one instruction can finish every cycle."
    ]
  },
  {
    "topicId": "m02-data-hazards",
    "intro": "A data hazard happens when an instruction needs a result that an earlier instruction has not finished yet. Without help, the pipeline must wait (stall). Forwarding is the help: the result is passed straight from a pipeline latch to the ALU, before it is written back.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a kitchen line. One cook chops onions, the next one fries them. If the frying cook waits until the chopped onions are put away in a box on the shelf, time is lost. It is faster to hand the chopped onions directly across the counter.",
          "Forwarding is handing the result across the counter instead of putting it away first."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "An instruction reads its registers in ID. If an earlier instruction that writes one of those registers is still in EX or MEM, the value is not in the register file yet. Without forwarding, the reading instruction waits in ID, and bubbles enter the pipeline. With forwarding, the value is taken from the EX/MEM or MEM/WB latch and fed into the ALU just in time.",
          "One case forwarding cannot fully fix: a LOAD followed right away by an instruction that uses the loaded value. The value only exists at the end of the LOAD’s MEM stage, so the next instruction must wait one cycle (the load-use hazard)."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The lab program is LOAD R1, [0] followed by ADD R2, R1, R3, with forwarding on.",
          "**Cycle 3:** LOAD is in EX, ADD in ID. ADD needs R1, which the LOAD has not read from memory yet.",
          "**Cycle 4:** LOAD moves to MEM; its value appears only at the end of this cycle. ADD must wait in ID, and a bubble enters EX.",
          "**Cycle 5:** ADD enters EX, and R1 = 7 is forwarded from the MEM/WB latch. One stall in total. In the other lab program, with four readers of R1, forwarding removes all 4 stalls (13 cycles become 9)."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Every modern CPU forwards results between its execution units. Compilers help too: they reorder instructions so that a load is not followed directly by its use. The operating system is not involved: this is all inside the core."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Load-use hazard** scenario. Press **Play** and watch the bubble in EX in cycle 4, then the green forwarding path. Turn **Forwarding** off and on in the data-hazard scenario to compare the cycle counts."
        ]
      }
    ],
    "summary": [
      "A data hazard is waiting for a result that is not ready. Forwarding removes most stalls; a load followed by its use still costs one cycle."
    ]
  },
  {
    "topicId": "m02-control-hazards",
    "intro": "A control hazard happens at a branch. The pipeline must fetch the next instruction before it knows whether the branch jumps. It guesses (branch prediction). If the guess is wrong, the instructions fetched after the branch are thrown away (flushed), and cycles are lost.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of driving to a junction where you are not sure of the way. You do not stop the car; you guess and keep driving. If the guess was right, no time is lost. If it was wrong, you must turn back, and the time spent on the wrong road is lost.",
          "A good guesser is wrong much less often."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "In the lab’s pipeline the branch is resolved in EX, two stages after fetch. So two instructions are already in IF and ID when the outcome is known. A wrong guess flushes both and costs two cycles.",
          "The simplest prediction is “never taken”. A 2-bit predictor keeps a small counter for each branch: it goes up when the branch is taken and down when it is not, and predicts “taken” when the counter is 2 or 3. So a loop branch, which is taken many times in a row, is predicted correctly after it is first seen."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A loop runs 5 times. Its branch jumps back 4 times and falls through once.",
          "**Predict not taken:** every jump back is a wrong guess, so there are 4 flushes, 8 lost cycles.",
          "**2-bit predictor:** the first jump back is a miss (the counter starts at 1). After that the counter says “taken”, and the next three jumps are right. The final fall-through is a miss. That is 2 flushes, 4 cycles fewer."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Real CPUs have predictors that are right far more than 95% of the time, because a wrong guess in a 15-to-20-stage pipeline wastes many cycles. The operating system is not involved. But it matters for security: the Spectre attacks (2018) used branch prediction, and **Linux** and **Windows** added protections in the kernel."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Control hazards and branch prediction** scenario. Watch the ✕ marks in the chart when a branch is mispredicted, then switch to the **2-bit predictor** and compare the number of flushes."
        ]
      }
    ],
    "summary": [
      "At a branch the pipeline must guess. A wrong guess flushes instructions; a good predictor makes few wrong guesses."
    ]
  },
  {
    "topicId": "m02-structural-hazards",
    "intro": "A structural hazard happens when two pipeline stages need the same piece of hardware in the same cycle. One of them must wait.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a small office with one photocopier. If two people need it at the same moment, one waits. Buying a second photocopier removes the waiting.",
          "In a CPU, the “photocopier” can be a memory port, an ALU or a register-file port."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The classic example is memory. IF reads an instruction from memory every cycle. MEM reads or writes data for LOAD and STORE. If there is only one memory port, IF cannot fetch in a cycle when a LOAD or STORE is in MEM, so the fetch is delayed by a cycle.",
          "Real CPUs avoid this by having separate L1 instruction and data caches, so fetches and data accesses use different hardware."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The lab program has two LOADs and a STORE.",
          "**One shared memory port:** each time a LOAD or STORE reaches MEM, IF cannot fetch that cycle. The program gets extra stalls, and the total cycles grow by the same number.",
          "**Separate instruction and data caches:** no conflict, no stalls. The results in the registers are exactly the same in both cases; only the time is different."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "All modern x86 and ARM cores have separate L1 instruction and data caches for this reason, plus several ALUs and register-file ports. The operating system does not see structural hazards."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Structural hazard** scenario with **One shared memory port** switched on. Watch the cycles in which fetch must wait, then switch it off and compare the cycle count."
        ]
      }
    ],
    "summary": [
      "A structural hazard is two stages needing the same hardware at once. More hardware, such as separate instruction and data caches, removes it."
    ]
  },
  {
    "topicId": "m02-superscalar-ooo",
    "intro": "A superscalar CPU can start more than one instruction per cycle. An out-of-order CPU can also start instructions in a different order than the program, as long as their inputs are ready. The results are still made visible (committed) in program order.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a restaurant with several cooks. Orders arrive in a list. If dish 1 has to wait for bread to finish baking, a smart kitchen does not stop; the other cooks prepare dishes 2 and 3 meanwhile. But the dishes are still served to each table in the order they were ordered.",
          "Several cooks is superscalar; not waiting for dish 1 is out-of-order; serving in order is in-order commit."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "A superscalar core has several execution units and can issue, for example, two instructions per cycle if they do not depend on each other. An in-order core still stops at the first instruction whose inputs are not ready.",
          "An out-of-order core looks at a window of upcoming instructions and starts any whose inputs are ready. The reorder buffer (ROB) keeps every instruction in program order, and a result is committed only when all older instructions have been committed. So the program cannot tell that the work was done in a different order."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A LOAD misses in the cache and takes 6 cycles. Only the ADD right after it needs the loaded value; the next four instructions do not.",
          "**In-order (two-wide):** the ADD must wait for the load, and nothing behind it may start, so the core sits idle during the miss.",
          "**Out-of-order:** while the load is waiting, the four independent instructions run. When the load finishes, only the ADD is left. The program finishes in fewer cycles, and the reorder buffer still commits everything in the original order."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Modern x86 and ARM cores issue 4 to 8 micro-ops per cycle and keep hundreds of instructions in their reorder buffers. This is invisible to **Linux** and **Windows**: the operating system only sees instructions finish in program order."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Out-of-order execution** scenario. Switch between **In-order** and **Out-of-order** and watch the execution units: in out-of-order mode they keep working during the load miss."
        ]
      }
    ],
    "summary": [
      "Superscalar cores start several instructions per cycle; out-of-order cores start ready instructions early, but commit in program order."
    ]
  },
  {
    "topicId": "m02-speculative-execution",
    "intro": "Speculative execution means the CPU runs instructions after a branch before it knows if the branch goes that way. If the guess was right, the work is already done. If it was wrong, the results are thrown away (squashed) and never become visible.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a waiter who starts preparing your usual coffee as soon as you walk in, before you order. If you order your usual, it is ready at once. If you order something else, the waiter pours the coffee away. No harm is done, only some work was wasted.",
          "The important rule is that the wrong coffee is never served."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The branch predictor guesses the outcome. The core fetches and executes instructions along the guessed path, keeping their results in the reorder buffer, not in the real registers. When the branch is resolved, the core either commits those results (right guess) or squashes them (wrong guess) and fetches the correct path."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A branch depends on a slow LOAD. The predictor guesses “taken”, so the core starts two instructions of the loop body.",
          "**Cycles 1 and 2:** the two loop-body ADDs run speculatively and finish, but they wait in the reorder buffer.",
          "**Cycle 5:** the load has finished, so the branch can run.",
          "**Cycle 6:** the branch resolves as not taken. The two ADDs are squashed; their results never reach the registers. Only the STORE after the branch commits."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "All high-performance CPUs speculate. In 2018 the Spectre and Meltdown attacks showed that squashed work can still leave traces in the caches. **Linux** and **Windows** responded with kernel page-table isolation (KPTI on Linux, KVA Shadow on Windows) and other mitigations, which add some cost to system calls."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Speculative execution** scenario. Watch the loop-body instructions run early, then turn red and get crossed out when the branch resolves."
        ]
      }
    ],
    "summary": [
      "Speculative execution runs past a predicted branch; wrong-path results are squashed and never committed."
    ]
  },
  {
    "topicId": "m02-smt",
    "intro": "Simultaneous multithreading (SMT), called Hyper-Threading by Intel, lets one core run two hardware threads at the same time. The two threads share the core’s execution units, so when one thread is waiting, the other can use them.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a single cook with two orders. While order A is in the oven, the cook does not stand still but works on order B. The cook is not faster, but there is less idle time.",
          "With SMT, one core is that cook, and the two hardware threads are the two orders."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each hardware thread has its own registers and program counter, but they share the caches and execution units. Every cycle the core fills its issue slots with ready instructions from both threads. When one thread stalls on a cache miss, the other thread’s instructions fill the gap.",
          "SMT does not double performance; a typical gain is 15 to 30%, because the threads compete for the same units."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Thread 0 starts with a LOAD that misses in the cache, and its next two instructions need the loaded value. Thread 1 has four short instructions.",
          "**With SMT:** while thread 0 waits for its load, thread 1’s instructions use the free issue slots. When the load returns, thread 0 continues.",
          "**Without SMT (one thread after the other):** the core waits through thread 0’s miss before it can do thread 1’s work. The same work takes more cycles."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "The operating system sees each hardware thread as a separate logical CPU. A 4-core CPU with SMT shows 8 CPUs in **Linux** (nproc) and 8 “logical processors” in **Windows** Task Manager. Both schedulers know which logical CPUs share a core and prefer to spread busy threads across different cores first."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Simultaneous multithreading** scenario. Compare **SMT** with **One thread after the other** and watch thread 1 fill the execution units during thread 0’s cache miss."
        ]
      }
    ],
    "summary": [
      "SMT lets two hardware threads share one core, so one can work while the other waits."
    ]
  },
  {
    "topicId": "m02-simd",
    "intro": "SIMD (Single Instruction, Multiple Data) means one instruction works on several numbers at once. A vector register holds, for example, 8 numbers, and one vector ADD adds all 8 pairs in a single instruction.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of stamping envelopes. You can stamp them one at a time, or use a stamp with 8 heads that stamps 8 envelopes with one press. The press takes about the same time, but does 8 times the work.",
          "SIMD is the 8-headed stamp."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The CPU has wide vector registers, such as 128-bit (SSE), 256-bit (AVX) or 512-bit (AVX-512) registers on x86, and 128-bit NEON registers on ARM. A 256-bit register holds 8 numbers of 32 bits. A vector instruction applies the same operation to every lane.",
          "SIMD works best on regular data, such as arrays, pixels, sound samples and the maths used in machine learning."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Add two arrays a and b of 8 numbers each into c.",
          "**Scalar:** 8 separate ADD instructions, c[0] = a[0] + b[0], then c[1], and so on. 8 instructions to fetch, decode and execute.",
          "**SIMD:** one VADD instruction adds all 8 lanes at once. 1 instruction instead of 8."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "The operating system must save and restore the large vector registers on every context switch, which makes switches more expensive. **Linux** and **Windows** use the XSAVE instruction for this, and save the vector state only when a thread has actually used it."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **SIMD** scenario. Compare **8 scalar ADDs** with **1 vector ADD**: the instruction count and the cycles both drop."
        ]
      }
    ],
    "summary": [
      "SIMD applies one instruction to many numbers at once, using wide vector registers."
    ]
  },
  {
    "topicId": "m02-risc-cisc",
    "intro": "RISC (Reduced Instruction Set Computer) CPUs have simple instructions of a fixed size; memory is used only through LOAD and STORE. CISC (Complex Instruction Set Computer) CPUs, such as x86, also have complex instructions that can read memory, calculate and write memory in one instruction.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of two cookbooks. One has short, simple steps: “take flour”, “add water”, “stir”. The other has big combined steps: “make the dough”. The second book is shorter to read, but each step is harder to follow.",
          "Modern CPUs combine both ideas: they accept complex instructions but split them into simple steps inside."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "On a RISC CPU (ARM, RISC-V), to add a register to a value in memory you write three instructions: load the value, add, store it back. On a CISC CPU (x86) one instruction, ADD [x], R1, does all three.",
          "Inside a modern x86 core, the decoder splits that one instruction into three simple micro-ops, load, add and store, and the rest of the core schedules them like RISC instructions. So today the difference is mostly in the instruction format and the decoder."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The instruction ADD [x], R1 means “memory word x = memory word x + R1”.",
          "**Micro-op 1:** load t ← [x] (2 cycles, from the cache).",
          "**Micro-op 2:** add t ← t + R1 (waits for micro-op 1).",
          "**Micro-op 3:** store [x] ← t (waits for micro-op 2).",
          "A RISC program writes exactly these three steps as three instructions."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "x86-64 (CISC) runs most desktop and server **Linux** and **Windows** systems; ARM64 (RISC) runs phones, Apple’s newer Macs, many servers and Windows on ARM laptops. Both operating systems are compiled separately for each instruction set."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **CISC instruction and micro-ops** scenario. Watch the one CISC instruction run as three micro-ops, each waiting for the one before."
        ]
      }
    ],
    "summary": [
      "RISC uses simple instructions; CISC adds complex ones, which modern x86 CPUs split into simple micro-ops."
    ]
  },
]);
