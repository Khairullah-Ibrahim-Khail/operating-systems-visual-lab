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
]);
