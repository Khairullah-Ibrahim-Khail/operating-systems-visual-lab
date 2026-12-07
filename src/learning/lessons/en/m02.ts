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
  {
    "topicId": "m02-interrupt-controller",
    "intro": "The interrupt controller collects interrupt requests from devices, such as the timer, the disk and the network card, decides which one is most urgent, and signals the CPU. The CPU takes the interrupt between two instructions.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a receptionist in front of a busy manager. Many people want the manager’s attention. The receptionist collects the requests, lets the most urgent one through first, and holds the others until the manager is free.",
          "Without the receptionist, every device would have to interrupt the CPU directly, all at once."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each device has an interrupt line (IRQ). When it raises the line, the controller records the request. If interrupts are enabled (the IF flag), the controller sends the most urgent request to the CPU. The CPU finishes its current instruction, saves where it was, switches to kernel mode and runs that interrupt’s service routine (ISR). The ISR ends by sending End-Of-Interrupt (EOI) to the controller.",
          "If an ISR re-enables interrupts, a more urgent request can interrupt the ISR itself (a nested interrupt). A less urgent request waits."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The disk raises IRQ 14 while the program runs.",
          "**The disk ISR starts.** The CPU saves the program’s return address on the kernel stack and runs the disk ISR. The ISR re-enables interrupts.",
          "**The timer raises IRQ 0.** It is more urgent than the disk, so the CPU interrupts the disk ISR. It saves the ISR’s return address on the same kernel stack and runs the timer ISR.",
          "**Returns.** The timer ISR ends with IRET and returns to the disk ISR. The disk ISR ends with IRET and returns to the program, which continues as if nothing happened."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "x86 PCs use the APIC: a local APIC in every core and an I/O APIC for the devices; modern devices often send MSI messages instead of using lines. On **Linux**, /proc/interrupts lists every interrupt line and how often it has fired on each CPU. On **Windows**, interrupts are handled at raised IRQL levels; the tool xperf or Windows Performance Analyzer shows interrupt time."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Nested interrupts and priorities** scenario. Watch the disk ISR start, the timer interrupt it, and both return in order. The Interrupts panel shows IF, the pending requests and the running ISRs."
        ]
      }
    ],
    "summary": [
      "The interrupt controller collects device requests, picks the most urgent one, and signals the CPU, which takes it between instructions."
    ]
  },
  {
    "topicId": "m02-timer",
    "intro": "The hardware timer is a small clock device that raises an interrupt at regular intervals, for example every millisecond. Each timer interrupt gives control back to the kernel, even if a program never gives up the CPU by itself.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a kitchen timer that rings every 10 minutes. Even if the cook is busy, the ring makes them stop and check the oven. Without it, the cook might forget the oven completely.",
          "The timer is how the operating system makes sure no program can keep the CPU forever."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The kernel programs the timer when it starts. Each time the timer fires, the CPU interrupts the running program between two instructions and runs the timer ISR in kernel mode. The ISR updates the time and lets the scheduler check whether the running thread has used up its time slice. If it has, the scheduler switches to another thread."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The lab’s timer program counts in R1: 1, then +1, +1, +1.",
          "**After two instructions** the timer raises IRQ 0. The CPU finishes the current instruction first.",
          "**Interrupt entry.** The CPU saves the return address (2) and the flags on the kernel stack and jumps to the timer ISR.",
          "**ISR.** It counts the tick and sends EOI. **IRET** returns to instruction 2, and the program finishes with R1 = 4, exactly as if it had never been interrupted."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** used to tick at a fixed rate (HZ, often 250 or 1000 times per second); today it can stop the tick when a CPU is idle (tickless, NO_HZ). **Windows** uses a clock interrupt of about 15.6 ms by default, which programs can ask to shorten. Both use the local APIC timer of each core."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Timer interrupt** scenario. Watch the timer signal the interrupt controller, the CPU enter kernel mode, and IRET bring it back."
        ]
      }
    ],
    "summary": [
      "The timer interrupts the CPU regularly, so the kernel regains control and can switch threads."
    ]
  },
  {
    "topicId": "m02-memory-hierarchy",
    "intro": "The memory hierarchy is the set of storage levels in a computer, from small and fast to big and slow: registers, the L1, L2 and L3 caches, RAM, and storage (SSD or hard disk).",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of where you keep things at home. Your keys are in your pocket (instant), today’s papers are on your desk, this month’s files are in a drawer, and old boxes are in the attic. You keep what you use most where it is fastest to reach.",
          "The CPU does the same: data that is used often stays in the fast levels."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each level is larger, slower and cheaper per byte than the one above it. When the CPU needs data, it looks in the fastest level first. If the data is not there (a miss), it looks in the next level, and a copy is brought up for next time. Because programs use the same data again and again (locality), most accesses are served by the fast levels."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Typical times on a 2024 desktop: a register about 0.25 ns, L1 1 ns, L2 3.5 ns, L3 12 ns, RAM 80 ns, and an SSD about 60,000 ns.",
          "**Data in L1:** 0.25 + 1 = 1.25 ns.",
          "**Data only in RAM:** the CPU checks every cache level first: 0.25 + 1 + 3.5 + 12 + 80 ≈ 97 ns.",
          "**Data only on the SSD:** about 60,000 ns more. If a register read took 1 second, the SSD read would take almost 3 days."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, lscpu shows the cache sizes and free -h shows RAM. On **Windows**, Task Manager under Performance shows the L1, L2 and L3 sizes. Both operating systems keep recently used file data in RAM (the page cache) so that disk reads are rare."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Memory** lab’s memory hierarchy view. Four loads look for their data level by level, and the chart shows how long each one takes."
        ]
      }
    ],
    "summary": [
      "Storage is arranged from small and fast to big and slow. The fast levels hold copies of the data used most."
    ]
  },
  {
    "topicId": "m02-cache",
    "intro": "A cache is a small, very fast memory that keeps copies of recently used data from a slower memory. When the data is found in the cache (a hit), the CPU gets it quickly; when it is not (a miss), it must come from the slower memory.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of the small fridge next to a café’s counter. The milk used for every coffee is kept there, so the barista does not walk to the big cold room each time. Only when the small fridge runs out does someone fetch more from the cold room.",
          "The cache is the small fridge; RAM is the cold room."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Memory is copied into the cache in blocks called lines (64 bytes on most CPUs; 4 words in the lab). On a miss, the whole line is brought in, so the next accesses to nearby data are hits. When the cache is full, an old line is replaced.",
          "Separate L1 caches hold instructions and data, so fetching code and reading data do not get in each other’s way."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "In the lab, the first instruction is fetched at address 0.",
          "**First fetch:** the L1 instruction cache is empty, a miss. Line 0 (addresses 0 to 3) is copied from RAM.",
          "**Next three fetches:** addresses 1, 2 and 3 are in the same line, so they are hits.",
          "**Data:** LOAD R1, [20] misses in the L1 data cache and brings in line 5 (addresses 20 to 23). LOAD R2, [21] is then a hit."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Caches are managed entirely by hardware; **Linux** and **Windows** do not decide what is cached. But they care about cache behaviour: the scheduler tries to keep a thread on the same core so its data stays in that core’s cache, and the kernel aligns hot data to cache lines."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Arithmetic with memory** program. The first access to each line shows “RAM → cache” (a miss); later accesses to the same line go straight from the cache."
        ]
      }
    ],
    "summary": [
      "A cache keeps copies of recently used memory. Hits are fast; a miss brings a whole line from slower memory."
    ]
  },
  {
    "topicId": "m02-cache-levels",
    "intro": "Modern CPUs have three levels of cache. L1 is the smallest and fastest, inside each core. L2 is larger and a little slower, usually also per core. L3 is the largest, shared by all cores. Then comes RAM.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a library system. Your desk holds a few books (L1). A shelf next to you holds more (L2). The library’s main hall holds many more, shared by everyone (L3). Books not in the hall must be ordered from the store in another building (RAM).",
          "Each step out is bigger, but slower to reach."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "A load first looks in L1. On a miss it tries L2, then L3, then RAM. When the data is found, copies are kept in the closer levels for next time. Because L3 is shared, it also helps cores exchange data.",
          "Typical sizes: L1 about 32 to 48 KiB per core, L2 about 1 to 2 MiB per core, L3 tens of MiB shared."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A load needs data that is only in RAM.",
          "**L1** (about 1 ns): miss. **L2** (about 3.5 ns): miss. **L3** (about 12 ns): miss.",
          "**RAM** (about 80 ns): found. The line is copied into L3, L2 and L1.",
          "**Next time** the same data is needed, it is an L1 hit: about 1 ns instead of about 97 ns."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, lscpu or the files in /sys/devices/system/cpu/cpu0/cache show each level’s size and which cores share it. On **Windows**, Task Manager shows the L1, L2 and L3 sizes. Both schedulers know which cores share an L3 when they move threads."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Memory** lab’s memory hierarchy view. Four loads look for their data level by level, and the chart shows how long each one takes."
        ]
      }
    ],
    "summary": [
      "L1, L2 and L3 caches sit between the core and RAM, each bigger and slower than the one before."
    ]
  },
  {
    "topicId": "m02-ram-rom",
    "intro": "RAM (random-access memory) is the main working memory: fast, readable and writable, but it loses its contents when the power goes off. ROM (read-only memory), today usually flash memory, keeps its contents without power and holds the firmware that starts the computer.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a whiteboard and a printed poster. You write and erase on the whiteboard all day (RAM), but it is wiped clean every evening. The poster (ROM) stays on the wall, and it tells you how to start the day.",
          "A computer needs both: a place to work and permanent instructions to start up."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When the computer is switched on, RAM is empty. The CPU starts running the firmware (UEFI or BIOS) stored in flash memory on the motherboard. The firmware tests the hardware, finds the boot loader on the disk, and loads it into RAM. The boot loader then loads the operating system kernel into RAM, and from then on programs run from RAM."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "You press the power button.",
          "**Firmware:** the CPU runs UEFI from the flash chip; RAM is still empty.",
          "**Boot loader:** UEFI loads the boot loader (for example GRUB or the Windows Boot Manager) from the SSD into RAM.",
          "**Kernel:** the boot loader loads the kernel into RAM and starts it. Everything you then run is copied from the SSD into RAM before it runs. When you switch off, everything in RAM is lost; the firmware in flash stays."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Modern PCs use DDR4 or DDR5 RAM and UEFI firmware in SPI flash. On **Linux**, free -h shows RAM use and dmidecode shows the memory modules; on **Windows**, Task Manager shows the RAM speed and slots used. Both are started by UEFI."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Memory** lab’s memory hierarchy view. Four loads look for their data level by level, and the chart shows how long each one takes."
        ]
      }
    ],
    "summary": [
      "RAM is fast working memory that forgets without power; ROM/flash keeps the firmware that starts the computer."
    ]
  },
  {
    "topicId": "m02-secondary-storage",
    "intro": "Secondary storage, such as SSDs and hard disks, keeps files and programs permanently, even without power. It is much larger and cheaper than RAM, but much slower, so programs are copied into RAM to run.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a warehouse and a shop. The shop shelves (RAM) are small but customers can reach them instantly. The warehouse (storage) holds everything, but fetching from it takes a truck trip.",
          "The operating system decides what is brought from the warehouse to the shelves, and when."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Storage is read and written in blocks (often 4 KiB). An NVMe SSD connects over PCIe and answers in tens of microseconds; a hard disk must move its head and wait for the platter, taking milliseconds. The storage controller copies data to RAM by DMA and raises an interrupt when it is done.",
          "Storage also backs virtual memory: pages that do not fit in RAM can be written to a swap area and read back on a page fault."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A program reads a 4 KiB block of a file.",
          "**Request:** the kernel asks the SSD controller to read the block into a page of RAM.",
          "**Transfer:** the SSD copies the block into RAM by DMA, without the CPU copying each byte. Meanwhile the CPU runs other threads.",
          "**Done:** the SSD raises an interrupt; the kernel marks the read as finished and wakes the program. About 60 microseconds passed, 750 times longer than a RAM access."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, lsblk lists the disks and iostat shows how busy they are; swap space is a partition or a swap file. On **Windows**, Disk Management lists the disks, Resource Monitor shows disk activity, and pagefile.sys is the swap file."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Memory** lab’s memory hierarchy view. Four loads look for their data level by level, and the chart shows how long each one takes."
        ]
      }
    ],
    "summary": [
      "Storage keeps data permanently. It is large but slow, so the OS copies what is needed into RAM."
    ]
  },
  {
    "topicId": "m02-memory-bus",
    "intro": "The memory bus is the set of wires between the CPU’s memory controller and the RAM modules. It carries addresses, data and control signals.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a road between a factory and its warehouse. Trucks carry requests one way and goods back. The wider the road, the more goods move at once.",
          "The memory bus is that road; its speed limits how fast the CPU can get data from RAM."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The memory bus is made of three groups of wires: the address bus says which memory location, the data bus carries the value, and the control bus says whether it is a read or a write and when. On a cache miss, the memory controller puts the address on the bus, the RAM returns the data, and the line is copied into the caches."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The lab’s LOAD R1, [20] misses in the cache.",
          "**Address:** the address of line 5 travels from the memory controller to RAM.",
          "**Control:** the controller signals a read.",
          "**Data:** RAM sends back the 4 words of the line, including the value 7, which goes up through the caches to the MDR."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "DDR5 memory moves data on a 64-bit-wide channel (two 32-bit subchannels) at several billion transfers per second; desktops have two channels. On **Linux**, dmidecode -t memory shows the speed; on **Windows**, Task Manager shows the memory speed and slots."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Arithmetic with memory** program at its first memory access. Watch the address go to the MAR and the value come back through the caches into the MDR."
        ]
      }
    ],
    "summary": [
      "The memory bus is one part of the connection between the CPU and memory."
    ]
  },
  {
    "topicId": "m02-data-bus",
    "intro": "The data bus carries the actual values between the CPU and memory or devices. Its width, the number of bits moved at once, sets how much data travels per transfer.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a conveyor belt that carries boxes from a store room. A wider belt carries more boxes in each trip.",
          "The data bus is the belt for the values themselves."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When the CPU reads memory, the value comes back over the data bus; when it writes, the value goes out over it. The address bus says where, the control bus says read or write, and the data bus carries what."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The lab’s LOAD R1, [20] reads memory.",
          "**Where:** the address 20 is sent on the address bus.",
          "**What:** the value 7 comes back on the data bus into the MDR.",
          "**Later:** STORE R1, [23] sends the value 36 out on the data bus, to address 23."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "A DDR5 channel has a 64-bit data path; inside the CPU, caches move whole 64-byte lines. The width of the data bus is hardware; **Linux** and **Windows** only see faster or slower memory."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Arithmetic with memory** program at its first memory access. Watch the address go to the MAR and the value come back through the caches into the MDR."
        ]
      }
    ],
    "summary": [
      "The data bus is one part of the connection between the CPU and memory."
    ]
  },
  {
    "topicId": "m02-address-bus",
    "intro": "The address bus carries the memory address the CPU wants to read or write. The number of address lines limits how much memory can be addressed.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a house number on an envelope. The postman uses it to find the right house. With 3-digit numbers you can address at most 1,000 houses.",
          "The address bus carries the house number of the memory location."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The MAR holds the address; on a memory access its value goes out on the address bus. With n address lines, 2ⁿ different addresses can be selected: 32 lines give 4 GiB, which is why old 32-bit systems could not use more than 4 GiB of RAM easily."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The lab’s LOAD R1, [20] reads memory word 20.",
          "**MAR:** the address 20 is put into the MAR.",
          "**Address bus:** the address goes out to memory, which selects word 20.",
          "**Data bus:** the value 7 comes back."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "x86-64 CPUs use 48-bit (or 57-bit) virtual addresses and up to 52-bit physical addresses. **Linux** and **Windows** on 64-bit hardware can therefore use terabytes of RAM; on Linux, /proc/cpuinfo shows the “address sizes” line."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Arithmetic with memory** program at its first memory access. Watch the address go to the MAR and the value come back through the caches into the MDR."
        ]
      }
    ],
    "summary": [
      "The address bus is one part of the connection between the CPU and memory."
    ]
  },
  {
    "topicId": "m02-control-bus",
    "intro": "The control bus carries the signals that coordinate the other buses: read or write, the clock, acknowledgements, and interrupt requests.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of the traffic lights and signals at a junction. They carry no cars, but without them the cars on the roads would crash.",
          "The control bus carries the signals that say when and how data moves."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When the CPU accesses memory, the control signals say “read” or “write” and when the address and data are valid. Devices use control lines to request interrupts and to say a transfer is finished."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The lab’s STORE R1, [23] writes memory.",
          "**Address bus:** 23. **Data bus:** 36.",
          "**Control bus:** the “write” signal tells memory to store the value, not to read.",
          "For a LOAD the same buses are used, but the control bus signals “read”."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Modern systems replace one shared control bus with many point-to-point links and packet protocols (PCIe, DDR command lines), but the job is the same. **Linux** and **Windows** never drive these signals directly; device drivers program the controllers that do."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Arithmetic with memory** program at its first memory access. Watch the address go to the MAR and the value come back through the caches into the MDR."
        ]
      }
    ],
    "summary": [
      "The control bus is one part of the connection between the CPU and memory."
    ]
  },
  {
    "topicId": "m02-io-controllers",
    "intro": "An I/O controller (or device controller) is the electronics that run one device, such as an SSD, a network card or a USB port. The CPU does not move the device’s motors or signals itself; it gives commands to the controller, and the controller does the work.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a restaurant manager and the chef. The manager does not cook; they hand an order to the chef and go back to other work. When the dish is ready, the chef rings a bell.",
          "The device driver is the manager’s instructions for one kind of chef; the controller is the chef; the bell is the interrupt."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each controller has registers that the CPU reads and writes, usually mapped into the physical address space (memory-mapped I/O). The device driver writes a command, for example “read block 1000 into this RAM address”, and the controller carries it out, often copying data to RAM by DMA. When it is done, it raises an interrupt.",
          "So the CPU only spends a little time giving the command and handling the interrupt, and can run other threads in between."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A program reads a file block from the SSD.",
          "**Command:** the kernel’s NVMe driver writes a read command into the SSD controller’s queue.",
          "**Work:** the controller reads the flash chips and copies the block into RAM by DMA.",
          "**Done:** the controller raises an interrupt; the disk ISR runs and the waiting program is woken up."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, lspci -v lists the controllers and which driver each one uses. On **Windows**, Device Manager shows each controller and its driver. NVMe SSDs, network cards and GPUs all sit on PCIe; USB devices sit behind the USB host controller."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Nested interrupts** scenario: the disk controller finishes a transfer and raises an interrupt, and its ISR runs. Click the Disk, DMA and PCIe parts to read their roles."
        ]
      }
    ],
    "summary": [
      "An I/O controller runs a device. The CPU gives it commands and gets an interrupt when the work is done."
    ]
  },
  {
    "topicId": "m02-dma",
    "intro": "DMA (Direct Memory Access) lets a device copy data to or from RAM by itself, without the CPU moving each word. The CPU only starts the transfer and is told by an interrupt when it is finished.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of moving house. You could carry every box yourself, or hire a moving company: you tell them what to move and where, and you get on with other work until they call to say they are done.",
          "DMA is the moving company for data."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The driver tells the device or DMA engine three things: where the data is, where it should go in RAM, and how many bytes. The device then uses the memory bus to copy the data directly. When the transfer is complete, it raises an interrupt.",
          "Without DMA, the CPU would have to read every word from the device and write it to RAM, which would waste most of its time on large transfers."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A program reads 1 MiB from an SSD.",
          "**Without DMA:** the CPU would copy all the data word by word, unable to do anything else meanwhile.",
          "**With DMA:** the CPU writes one command and goes back to running other threads.",
          "**Done:** about a millisecond later, the SSD raises one interrupt; the ISR wakes the program, whose data is already in RAM."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "NVMe SSDs, network cards and GPUs all do DMA over PCIe. The IOMMU (Intel VT-d, AMD-Vi) restricts which RAM each device may access by DMA. **Linux** and **Windows** both use the IOMMU to protect the kernel from faulty or malicious devices."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Nested interrupts** scenario: the disk ISR records a block read that arrived by DMA. Click the DMA and Disk parts to read how they are connected."
        ]
      }
    ],
    "summary": [
      "DMA lets devices copy data to RAM by themselves; the CPU only starts the transfer and handles the final interrupt."
    ]
  },
  {
    "topicId": "m02-privileged-instructions",
    "intro": "Privileged instructions are instructions that only the kernel may run, because they control the whole machine: disabling interrupts, changing the page-table register (CR3), talking to devices directly, or halting the CPU. If a user program tries one, the CPU refuses and raises an exception.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a building where only the caretaker has the key to the power room and the master switches. Tenants can use the lights in their own flat, but if one tries to open the power room, the alarm goes off.",
          "The CPU’s privilege level is the key; the exception is the alarm."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The CPU always knows its current mode: user mode or kernel mode. In user mode it checks every privileged instruction before running it. If the mode is wrong, it does not run the instruction; it raises a general-protection fault and enters the kernel, which usually ends the program.",
          "A program that needs a privileged action, such as reading a file, asks the kernel with a system call; the kernel does it for the program, safely."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A user program tries to run CLI (disable interrupts).",
          "**Check:** the CPU is in user mode, so CLI is not allowed.",
          "**Fault:** the CPU raises a general-protection fault (#GP), saves the PC of the CLI, switches to kernel mode and runs the handler.",
          "**Result:** the handler terminates the program. Interrupts were never disabled, so the rest of the system keeps running."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "x86 CPUs have four rings; **Linux** and **Windows** use ring 0 for the kernel and ring 3 for programs. A privileged instruction in ring 3 raises #GP; Linux turns it into SIGSEGV, and Windows reports STATUS_PRIVILEGED_INSTRUCTION. ARM uses exception levels (EL0 for programs, EL1 for the kernel)."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Exception: privileged instruction** scenario. Watch CLI in user mode cause a #GP fault and the kernel handler take over."
        ]
      }
    ],
    "summary": [
      "Privileged instructions run only in kernel mode; in user mode the CPU raises a protection fault."
    ]
  },
  {
    "topicId": "m02-hardware-protection",
    "intro": "Hardware protection is the set of CPU features that stop a program from harming other programs or the kernel: user and kernel modes, memory protection by the MMU, the timer, and the checks on privileged instructions.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a block of flats. Each tenant has a key only to their own flat (memory protection), only the caretaker can enter the power room (kernel mode), and a rule says nobody may use the shared laundry for more than an hour (the timer).",
          "These rules are enforced by the building itself, not by asking tenants to be polite."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Four mechanisms work together. Dual mode: the CPU runs programs in user mode and the kernel in kernel mode. Privileged instructions: dangerous instructions only work in kernel mode. Memory protection: the MMU checks every access against the page tables and raises a fault on a forbidden one. The timer: it interrupts any program regularly, so the kernel always gets control back.",
          "When a check fails, the CPU raises an exception and the kernel decides what happens."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Three programs try to misbehave.",
          "**One runs CLI to stop interrupts:** a general-protection fault; the kernel ends it.",
          "**One writes into the kernel’s memory:** the page is marked kernel-only, so the MMU raises a page fault; the kernel ends it.",
          "**One loops forever:** the timer still interrupts it, the scheduler gives other programs their turn, and the system stays responsive."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** both rely on these mechanisms. Modern x86 CPUs add more: SMEP and SMAP stop the kernel from accidentally running or reading user memory, and the NX bit stops data pages from being run as code."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Exception: privileged instruction** scenario. The Memory lab’s protection view shows the memory checks, and the timer scenario here shows how the kernel regains control."
        ]
      }
    ],
    "summary": [
      "Dual mode, privileged instructions, memory protection and the timer together keep programs from harming each other or the kernel."
    ]
  },
  {
    "topicId": "m02-multiprocessor-architecture",
    "intro": "A multiprocessor system has several CPUs (or cores) that share the same memory and run at the same time. In symmetric multiprocessing (SMP), every CPU is equal and can run any thread, including the kernel.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a kitchen with several cooks sharing one fridge and one set of shelves. They can cook many dishes at once, but if two cooks grab the same bowl at the same moment, there is trouble unless they agree on rules.",
          "Sharing memory is what makes multiprocessors powerful, and what makes them tricky."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Every CPU runs its own instructions and has its own caches, while all CPUs share RAM. The hardware keeps the caches coherent. But coherence does not make a sequence of instructions atomic: if two CPUs each read, change and write the same variable, one update can be lost. Programs and the kernel need atomic instructions and locks for shared data."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Two cores both run counter++ as LOAD, ADD, STORE, starting from 0.",
          "**Both LOAD:** each core reads 0 into its own register.",
          "**Both ADD:** each register becomes 1.",
          "**Both STORE:** the second store overwrites the first. counter = 1, not 2: one update is lost.",
          "With an atomic increment (LOCK XADD), each core gets the cache line exclusively and does read, add and write as one step, so counter = 2."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** are SMP kernels: any CPU can run kernel code, so the kernel protects its own data with spinlocks and atomic operations. Asymmetric multiprocessing (AMP), where CPUs have fixed different roles, is mainly used in embedded systems."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Race between cores** scenario. Watch both cores load 0 and end with counter = 1; then open **Atomic increment** to see the correct result."
        ]
      }
    ],
    "summary": [
      "Multiprocessors run several CPUs over shared memory. Coherent caches are not enough; shared updates need atomic operations or locks."
    ]
  },
  {
    "topicId": "m02-multicore-architecture",
    "intro": "A multicore CPU puts several cores on one chip. Each core has private L1 and L2 caches, while the cores share the L3 cache and the memory controller. A cache-coherence protocol such as MESI keeps all copies of the same data consistent.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a team in one office where each person keeps photocopies of documents on their own desk. If someone changes a document, everyone else’s photocopies become wrong. A rule is needed: whenever you change a document, the others must throw away their copies.",
          "MESI is that rule, enforced by the hardware."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "In MESI, every cache line in a core’s cache is Modified (the only copy, changed), Exclusive (the only copy, unchanged), Shared (unchanged, others may have copies) or Invalid. Every cache listens (snoops) to the shared bus. A write to a Shared line sends an invalidation, so the other copies become Invalid; a read of a line that another core has Modified makes that core write it back and share it."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Three cores share x = 10.",
          "**Core 0 reads x:** no other copy, so it gets the line Exclusive.",
          "**Core 1 reads x:** both copies become Shared.",
          "**Core 1 writes x = 15:** it sends BusUpgr; core 0’s copy becomes Invalid and core 1’s becomes Modified. RAM still holds 10.",
          "**Core 0 reads x:** core 1 flushes the new value 15 to memory and to core 0. Both copies are Shared again, and every core sees 15."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Intel uses MESIF and AMD uses MOESI, extensions of MESI, and large chips use directories or snoop filters instead of broadcasting. **Linux** and **Windows** never see these messages, but they care: the schedulers keep threads near their data, and kernel code avoids two cores writing the same cache line (false sharing)."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Cache coherence (MESI)** scenario. Watch each core’s L1 state change letter and colour, and the bus messages travel between the caches."
        ]
      }
    ],
    "summary": [
      "Multicore chips share L3 and memory; the MESI protocol keeps every core’s cached copies consistent."
    ]
  },
]);
