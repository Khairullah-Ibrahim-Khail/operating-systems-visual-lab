import { collect } from './build';
import type { Lesson } from '../lesson.types';

/** Module 8, Memory Management. Simple English; every topic says what its lab shows. */
export const m08 = collect(<Lesson[]>[
  {
    "topicId": "m08-fundamentals",
    "intro": "Every program that runs needs memory. Its code and its data must be in RAM (the computer’s main memory) while it runs. Memory management is the work the operating system does to share RAM between all the running programs: it decides where each program goes, it keeps the programs apart, and it lets them share when they should.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a kitchen. The salt and the knife you use all the time are on the counter, right next to you. Food for this week is in the fridge, a few steps away. Big bags of rice are in the storeroom, which takes longer to reach. You keep the things you use most close to you, because walking to the storeroom every time would be slow.",
          "A computer stores data the same way, in levels. The CPU’s registers are the counter: tiny but instant. The caches are a small shelf next to the counter. RAM is the fridge: big, but slower. The disk is the storeroom: huge, but very slow. Memory management tries to keep the data a program needs in the fast levels, and it must also share the space fairly between many programs."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When the CPU needs a piece of data, it looks in the fastest level first. If the data is there, it is used right away. If it is not there, the CPU looks in the next, slower level, and so on. Every level it has to check adds more time.",
          "On top of this, the operating system has four jobs. It must be able to put a program anywhere in RAM, and move it later (relocation). It must stop one program from reading or changing another program’s memory (protection). It must let programs share memory when it is useful, for example one copy of a library for many programs (sharing). And it must give each program a simple view of its own memory, from address 0 upward, no matter where the program really is in RAM (a logical view)."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "Time of a load = the times of all the levels it checks, added together",
            "meaning": "Example: data in L1. Register 0.25 + L1 1 = 1.25 nanoseconds."
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "These are typical times on a 2024 desktop computer. A register answers in 0.25 nanoseconds (a nanosecond is one billionth of a second). The L1 cache needs 1 nanosecond, the L2 cache 3.5, the L3 cache 12 and RAM 80. The SSD (the disk) needs about 60,000 nanoseconds.",
          "**Load 1: the data is in a register.** It is found at once: 0.25 nanoseconds.",
          "**Load 2: the data is in the L1 cache.** The CPU checks the registers, then L1: 0.25 + 1 = 1.25 nanoseconds.",
          "**Load 3: the data is only in RAM.** The CPU checks the registers, L1, L2 and L3, and then RAM: 0.25 + 1 + 3.5 + 12 + 80 = 96.75 nanoseconds, about 97.",
          "**Load 4: the data is only on the SSD.** Everything above, plus 60,000 for the SSD: about 60,097 nanoseconds.",
          "To feel the difference, imagine that a register read takes 1 second. Then a read from RAM takes about 6 and a half minutes, and a read from the SSD takes almost 3 days."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "In **Linux**, the command lscpu shows the sizes of the caches, and free -h shows how much RAM is used. In **Windows**, Task Manager, under Performance, shows the L1, L2 and L3 cache sizes and the memory in use. Both systems give every program its own private view of memory, and both keep the data that programs use most in RAM and the caches."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Fundamentals** with the memory hierarchy. On the left, a pyramid shows each level with its size. Press **Play** and follow four loads as they look in one level after another, until they find the data. The chart shows the time of each load. Each step to the right is about ten times slower."
        ]
      }
    ],
    "summary": [
      "Memory is built in levels, from small and fast to big and slow. The operating system shares RAM between programs, keeps them apart and gives each one its own view of memory."
    ]
  },
  {
    "topicId": "m08-logical-addresses",
    "intro": "A logical address is an address as the program sees it. When a program says “read the number at address 1000”, the 1000 is a logical address. It is not the real place in RAM. The real place is called the physical address, and the hardware finds it for the program.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of two hotels. Both hotels have a room 101. When you say “room 101”, everyone in your hotel knows which room you mean. But the room 101 in the other hotel is a completely different room, in a different street. The room number is like a logical address. The street address of the room is like a physical address.",
          "Programs work the same way. Every program can use address 1000 for its own data, and they never get in each other’s way. A program does not need to know where it really is in RAM. This also lets the operating system put the program anywhere in RAM and move it later."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The CPU always works with logical addresses. Before a logical address reaches RAM, a small part of the CPU called the MMU (Memory Management Unit) changes it into a physical address. Each program has its own table that tells the MMU where its addresses really are.",
          "All the logical addresses a program can use are called its logical address space. It starts at 0 and goes up. Not every address in it is in use. A logical address can be in RAM, it can be on the disk for now (then the operating system first reads it back into RAM), or it can be unused. If a program uses an unused address, the program is stopped with an error."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Program A and program B are running at the same time. Both of them keep a number at logical address 1000.",
          "**Program A reads address 1000.** A’s table says that A’s address 1000 is at physical address 5000. So the MMU reads RAM at 5000.",
          "**Program B reads address 1000.** B’s table says that B’s address 1000 is at physical address 9000. So the MMU reads RAM at 9000.",
          "**Program A reads address 2000, which it never used.** A’s table has nothing for 2000, so the MMU stops and tells the operating system. The operating system ends program A with an error.",
          "Both programs used the same logical address 1000, but they reached different places in RAM. Neither program can see the other one’s data."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "In **Linux**, the file /proc/PID/maps (PID is the number of a program) lists the logical addresses a program uses for its code, its data and its stack. In **Windows**, the free tool VMMap shows the same thing. On a 64-bit computer, both Linux and Windows give each program up to 128 TB of logical addresses, even if the computer has only 16 GB of RAM. Using an unused address is called a “segmentation fault” in Linux and an “access violation” in Windows."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Fundamentals** with **Virtual memory basics**. Programs A and B use the same logical addresses, written the way real 64-bit addresses look, like 0x555555554000. Press **Play** and see that the same address goes to a different RAM frame for each program, that one page is on the disk, and that one address is not used at all."
        ]
      }
    ],
    "summary": [
      "A logical address is the address a program uses. The MMU changes it into the real physical address, so programs can use the same addresses without getting in each other’s way."
    ]
  },
  {
    "topicId": "m08-physical-addresses",
    "intro": "A physical address is the real place of a byte in the RAM chips. RAM is numbered from 0 up to its size, and every byte has its own number. Programs never see these numbers. Only the hardware and the operating system use them.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a very long street where every house has a number: 0, 1, 2, 3 and so on. The postman does not care what people call their house. He only uses the house number to deliver the letter. RAM is like this street, and every byte is one house. A computer with 16 GB of RAM has about 17 billion of these houses.",
          "Programs use their own logical addresses, but in the end the data must be read from a real place in RAM. The physical address is that real place. The operating system must also know which places are free and which are used, so that it never gives the same place to two programs."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The operating system divides RAM into equal pieces called frames. On Linux and Windows, one frame is usually 4 KB (4,096 bytes). Frame 0 is bytes 0 to 4,095, frame 1 is bytes 4,096 to 8,191, and so on.",
          "When a program uses a logical address, the MMU (the part of the CPU that translates addresses) finds which frame holds that part of the program. Then it adds the offset, which is the position inside the frame. The result is the physical address, and the CPU sends it to RAM."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "Physical address = frame number × frame size + offset",
            "meaning": "Example: frame 5, frame size 4,096, offset 8. 5 × 4,096 + 8 = 20,488."
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "One frame is 4,096 bytes. A program reads its logical address 8,200.",
          "**Step 1: find the page and the offset.** 8,200 ÷ 4,096 = 2, with 8 left over. So the address is in the program’s page 2, at position 8 inside that page.",
          "**Step 2: find the frame.** The program’s table says that its page 2 is in frame 5 of RAM.",
          "**Step 3: build the physical address.** 5 × 4,096 + 8 = 20,480 + 8 = 20,488. The CPU reads RAM at physical address 20,488.",
          "Another program also reads its logical address 8,200. Its page 2 is in frame 9, so its physical address is 9 × 4,096 + 8 = 36,872. The same logical address, but a different real place."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "In **Linux**, the file /proc/iomem shows which physical addresses belong to RAM and which belong to devices, like the graphics card. Linux keeps a small record for every frame of RAM. In **Windows**, this record is called the PFN database (page frame number database), and it says for every frame if it is free, in use or waiting to be written to disk. The free tool RAMMap shows it."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the address translation view. Press **Play** and follow an address: you see it split into parts, the MMU look up its frame, and the physical address appear. The RAM panel shows which frames are used and by whom."
        ]
      }
    ],
    "summary": [
      "A physical address is the real place of a byte in RAM. It is the frame number times the frame size, plus the offset inside the frame."
    ]
  },
  {
    "topicId": "m08-address-binding",
    "intro": "Address binding means deciding the real address of each variable and instruction of a program. A program is written with names, like “counter”. In the end, the CPU needs a number: the place in memory where counter is. Binding is the step that turns the name into that number.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a wedding invitation. When the card is printed, it says “the party is at the hall”. Later, someone writes the hall’s address on it. On the day, the taxi driver finds the exact building with a map. The place is fixed step by step, and the final address is known only at the end.",
          "Programs are the same. The person who writes the program does not know where it will be in memory. The address can be fixed at three moments: when the program is built (compile time), when it is put into memory (load time), or at every single access while it runs (execution time). The later it is fixed, the easier it is to move the program around."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "First, the compiler turns each source file into an object file. It does not know where counter will be, so it leaves an empty place and writes a note: “put the address of counter here”. Then the linker joins the object files into one program file and gives counter a position inside that file. Then the loader puts the program into memory and fixes the addresses that depend on where the program was placed. Finally, while the program runs, the MMU changes every logical address into a physical address."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "We follow one variable, counter, on Linux.",
          "**Compile.** The compiler makes app.o. The address of counter is unknown, so app.o only has a note that says where the address must go later.",
          "**Link.** The linker makes the program file app. counter is now at position 0x4010 inside the file (0x means the number is written in hexadecimal).",
          "**Load.** Linux puts the program at a random place in memory, 0x555555554000. So counter is at 0x555555554000 + 0x4010 = 0x555555558010. This is a logical address.",
          "**Run.** When the program reads counter, the MMU changes 0x555555558010 into the physical address 0x1a3f010, the real place in RAM."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Both **Linux** and **Windows** use all of these steps. Programs are placed at a random address each time they start (this is called ASLR, and it makes attacks harder), and the MMU translates every access. On Linux, readelf -r shows the notes the linker leaves for the loader. On Windows, these notes are in the .reloc part of the program file, and dumpbin /relocations shows them."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Address binding**. Press **Play** and follow counter from the compiler to the linker, the loader and the MMU. You can switch between Linux and Windows to see the real file names and addresses of each system."
        ]
      }
    ],
    "summary": [
      "Address binding turns names into real addresses. It can happen when the program is built, when it is loaded, or while it runs."
    ]
  },
  {
    "topicId": "m08-compile-time-binding",
    "intro": "Compile-time binding means that the real memory addresses are written into the program when it is built. The program then works only if it is loaded at exactly that place in memory.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a train ticket with a fixed seat number. You must sit in seat 42. If seat 42 is broken or someone else is sitting there, you cannot just take another seat. You need a new ticket.",
          "A program with compile-time binding is like that ticket. It is simple, and nothing has to be fixed when the program starts. But if its place in memory is already used, it cannot run there, and it must be built again for a new place."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When the compiler and linker build the program, they already know where it will be loaded. So they write the final addresses directly into the instructions. When the program is loaded, it is copied into memory exactly at that place, without any changes."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A program is built to start at address 1,000. Its variable counter is at address 1,200, and every instruction that uses counter has the number 1,200 written inside it.",
          "**Loaded at 1,000.** Everything works. Each instruction reads address 1,200, and counter is really there.",
          "**Address 1,000 is already used by another program.** If we put the program at 5,000 instead, the instructions still read address 1,200, which now belongs to someone else. The program would read the wrong data. So it cannot be moved. It must be built again for address 5,000."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Old **MS-DOS** .COM programs worked like this: they were always loaded at offset 0x100 (256) of their memory area. Small devices without an MMU, like simple microcontrollers, still use fixed addresses today. Normal programs on **Linux** and **Windows** do not, because those systems place programs at a random address every time."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Address binding**. The first stage shows what the compiler knows about counter: its address is not known yet, so a modern compiler leaves a note instead of a fixed address."
        ]
      }
    ],
    "summary": [
      "With compile-time binding, the addresses are fixed when the program is built, so the program can only run at that one place."
    ]
  },
  {
    "topicId": "m08-load-time-binding",
    "intro": "Load-time binding means that the real addresses are fixed when the program is loaded into memory. The program can be loaded anywhere, but once it is loaded, it cannot move.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of moving into a new flat. You write your new address on all your letters once, on the day you move in. After that, the address is fixed. If you move again, you have to change the address on every letter again.",
          "Load-time binding is the same. The loader writes the real addresses into the program once, when it is placed in memory."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The program file is built as if it starts at address 0. It also contains a list of all the places in the program that hold an address. This list is called the relocation list. When the loader puts the program in memory, it adds the start address to every place in the list."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A program is built as if it starts at 0. Its variable counter is at address 200, and two instructions use counter.",
          "**Loading.** The loader finds free memory at 50,000. It goes through the relocation list and adds 50,000 to both instructions. Now they read 50,000 + 200 = 50,200.",
          "**Running.** The program works, because counter really is at 50,200.",
          "**Moving later.** If the operating system wanted to move the program to 80,000, the instructions would still say 50,200. The program would read the wrong place. So with load-time binding, the program stays where it was loaded."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** both still do load-time fixes, together with execution-time binding. Because every program is placed at a random address (ASLR), the Linux loader ld.so and the Windows loader fix the addresses in the program’s data using the relocation list. On Windows, this list is the .reloc part of the .exe or .dll file."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Address binding** at the load stage. You see the loader place the program at a random address and fix the addresses, so counter gets its address only now."
        ]
      }
    ],
    "summary": [
      "With load-time binding, the loader fixes the addresses when it places the program, so the program can go anywhere but cannot move afterwards."
    ]
  },
  {
    "topicId": "m08-execution-time-binding",
    "intro": "Execution-time binding means that the real address is found again at every memory access, while the program runs. The hardware does this translation. Because of this, the operating system can move the program at any time.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a phone number. When you call a friend, you do not need to know where your friend is right now. The phone network finds your friend, even if they moved to another city yesterday. Your friend keeps the same number, and the network does the work.",
          "With execution-time binding, the program keeps its own addresses, and the hardware finds the real place every time. The program never notices if it was moved."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The program always uses its own logical addresses. At every access, the MMU (the part of the CPU that translates addresses) changes the logical address into a physical address. In the simplest form, the MMU adds a base number. In modern computers, it uses page tables. If the operating system moves the program, it only has to change the base number or the page tables."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A program uses address 200 for counter. The program is in memory at 50,000, so the MMU’s base number is 50,000.",
          "**Reading counter.** The program asks for address 200. The MMU adds the base: 50,000 + 200 = 50,200.",
          "**Moving the program.** The operating system copies the program to 80,000 and sets the base number to 80,000.",
          "**Reading counter again.** The program still asks for address 200. The MMU adds the new base: 80,000 + 200 = 80,200. The program did not notice anything."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** use execution-time binding for every program. The MMU translates every access through the program’s page tables. This is what lets them place programs anywhere, move pages to the disk and back, and share memory between programs."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Address binding** at the last stage. When the instruction runs, the CPU sends the logical address of counter, and the MMU turns it into the physical address."
        ]
      }
    ],
    "summary": [
      "With execution-time binding, the hardware translates every address while the program runs, so the program can be moved at any time."
    ]
  },
  {
    "topicId": "m08-relocation",
    "intro": "Relocation means that a program can be put anywhere in memory, and even moved later, and it still works. The program uses its own addresses starting from 0, and the hardware adds the place where the program really is.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of seat numbers in a cinema hall. Your ticket says “row 3, seat 5”. It does not matter which hall the film is in today. In hall A or hall B, you still go to row 3, seat 5 of that hall. The hall is the base, and your seat is counted from the start of the hall.",
          "Relocation works the same way. The operating system can put a program wherever there is free memory, and the program does not have to be changed."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The simplest hardware for this is the base register (also called the relocation register). It holds the start of the program in RAM. At every access, the CPU adds the base register to the program’s address. When the operating system switches to another program, it loads that program’s base into the register."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "Physical address = base + logical address",
            "meaning": "Example: base 30,000, logical address 1,234. 30,000 + 1,234 = 31,234."
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A program is in memory starting at 30,000, so the base register holds 30,000.",
          "**The program reads its address 1,234.** The hardware adds the base: 30,000 + 1,234 = 31,234. RAM is read at 31,234.",
          "**The operating system moves the program to 60,000.** It copies the program and puts 60,000 into the base register.",
          "**The program reads its address 1,234 again.** Now the hardware computes 60,000 + 1,234 = 61,234. The program itself did not change."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Modern **Linux** and **Windows** do not use a single base register. They get relocation from page tables: each page of a program can be in any frame of RAM. The base register is still used in some small chips (microcontrollers) and as the simplest model to learn the idea."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Relocation & protection**. The lab uses a base of 0x30000 (196,608). Press **Play** and see the hardware add the base to each address to get the physical address."
        ]
      }
    ],
    "summary": [
      "Relocation lets a program run anywhere in memory. The hardware adds the program’s base to every address."
    ]
  },
  {
    "topicId": "m08-protection",
    "intro": "Memory protection stops a program from reading or changing memory that does not belong to it. If a program tries, the hardware stops it and tells the operating system.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a building with many flats. Your key opens only your own flat. If you try to open your neighbour’s door, it stays locked. Nobody has to watch you all the time. The lock does the job.",
          "Without protection, a bug in one program could destroy the data of another program, or of the operating system itself. A bad program could also read your passwords from another program."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "In the simple model, there are two registers: the base (where the program starts) and the limit (how big the program is). At every access, the hardware checks that the address is smaller than the limit. If it is, it adds the base. If it is not, it stops the program.",
          "In modern computers, protection is in the page tables. Every page has permission bits: can it be written, can it be run as code, and can a normal program use it or only the operating system. The MMU checks these bits at every access."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "**Base and limit.** A program has base 30,000 and limit 8,000, so it owns addresses 30,000 to 37,999.",
          "It reads its address 1,234. That is smaller than 8,000, so it is allowed, and the real address is 31,234.",
          "It reads its address 9,000. That is not smaller than 8,000, so the hardware stops the access and calls the operating system.",
          "**Page permissions.** The program tries to write into its own code. The code pages are marked read-only, so this is stopped. Then it tries to run data on its stack as code. The stack is marked “no-execute”, so this is stopped too. This blocks many attacks. Finally, it tries to read a page of the operating system. That page is marked “kernel only”, so it is stopped as well."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "When the MMU stops an access, **Linux** ends the program with the message “segmentation fault” (the signal SIGSEGV). **Windows** reports an “access violation” (error code 0xC0000005). Both systems use the page permission bits of x86-64: writable, user or kernel, and no-execute (NX)."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Relocation & protection**. Press **Play**. The first three accesses are checked with base and limit, and the third one is outside the limit. The next ones are checked with page permissions, and you see each kind of protection fault."
        ]
      }
    ],
    "summary": [
      "Memory protection keeps each program inside its own memory. The hardware checks every access and stops the ones that are not allowed."
    ]
  },
  {
    "topicId": "m08-contiguous",
    "intro": "Contiguous allocation means that each program gets one single block of memory, all in one piece. The program’s code and data sit next to each other, from the start of the block to its end.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a bookshelf where every person must keep all their books together, side by side. When someone takes their books away, there is a gap. A new person can use that gap only if all their books fit into it.",
          "This is the oldest and simplest way to share memory. It is easy for the hardware: one base and one limit are enough for each program. But the free space slowly breaks into many small gaps."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The free parts of memory are called holes. When a program arrives, the operating system looks for a hole that is big enough. It gives the program the part it needs, and the rest stays a smaller hole. When a program finishes, its block becomes a hole again, and it joins any hole right next to it.",
          "There are different ways to choose the hole: First Fit, Best Fit, Worst Fit and Next Fit. Memory can also be cut into fixed partitions or variable partitions."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Memory has five free holes, in this order: 100 KB, 500 KB, 200 KB, 300 KB and 600 KB. Four programs ask for memory, one after another: P1 needs 212 KB, P2 needs 417 KB, P3 needs 112 KB and P4 needs 426 KB.",
          "**P1 arrives (212 KB).** The 100 KB hole is too small. The 500 KB hole is big enough, so P1 goes there. The rest, 500 − 212 = 288 KB, stays a hole.",
          "**P2 arrives (417 KB).** It does not fit in 100, 288, 200 or 300, so it goes into the 600 KB hole. 183 KB is left.",
          "After a few programs, the free memory is broken into many smaller holes. This is the main problem of contiguous allocation."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** do not give programs one contiguous block of RAM. They use paging. But the kernel still needs contiguous physical memory sometimes, for example for buffers that some devices read directly, and for that, the same problem of holes appears."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Contiguous allocation** with these holes and programs. Press **Play** and watch each program take part of a hole, and the holes get smaller."
        ]
      }
    ],
    "summary": [
      "In contiguous allocation, each program gets one block in one piece. It is simple, but free memory breaks into small holes."
    ]
  },
  {
    "topicId": "m08-fixed-partitioning",
    "intro": "Fixed partitioning divides memory into parts of fixed size before any program arrives. Each part, called a partition, can hold exactly one program. The partition sizes never change.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a parking lot with spaces of fixed size: some small, some big. A small car in a big space wastes the empty part of that space, and nobody else can use it. A big truck cannot park if all the big spaces are taken, even if there are many small empty spaces.",
          "Fixed partitioning is very simple to manage. The operating system only needs to know which partitions are free. But space is wasted inside the partitions."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When a program arrives, the operating system looks for a free partition that is big enough and puts the whole program into it. The program gets the whole partition, even if it needs less. The unused space inside the partition is wasted. This waste is called internal fragmentation."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Memory has five fixed partitions: 100 KB, 500 KB, 200 KB, 300 KB and 600 KB. P1 needs 212 KB, P2 needs 417 KB, P3 needs 112 KB and P4 needs 426 KB. Each one takes the first free partition that is big enough.",
          "**P1 (212 KB)** goes into the 500 KB partition. 500 − 212 = 288 KB is wasted inside it.",
          "**P2 (417 KB)** goes into the 600 KB partition. 183 KB is wasted.",
          "**P3 (112 KB)** goes into the 200 KB partition. 88 KB is wasted.",
          "**P4 (426 KB)** needs a free partition of at least 426 KB. Only 100 KB and 300 KB are free, so P4 must wait.",
          "In total, 288 + 183 + 88 = 559 KB is wasted inside the partitions, and still P4 cannot run."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Old systems like IBM OS/360 MFT used fixed partitions. **Linux** and **Windows** do not use them for programs. The same idea of fixed-size blocks is used inside the kernel, where memory is cut into blocks of a few fixed sizes to make it fast to hand out."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Contiguous allocation** with fixed partitions. Press **Play** and watch each program fill a partition. The empty part inside each partition is shown as wasted."
        ]
      }
    ],
    "summary": [
      "Fixed partitioning cuts memory into fixed parts, one program per part. It is simple, but the space left inside each part is wasted."
    ]
  },
  {
    "topicId": "m08-variable-partitioning",
    "intro": "Variable partitioning gives each program a block of exactly the size it needs. The rest of the free space stays free for other programs. The blocks are made when programs arrive, so their sizes change all the time.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of cutting cloth from a long roll. Each customer gets exactly the length they ask for. Nothing is wasted inside a piece. But after many customers, and some returned pieces, the roll is full of short leftover pieces that are too small for most people.",
          "Variable partitioning has no waste inside the blocks. But the free space breaks into many small holes between them."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When a program arrives, the operating system finds a hole that is big enough, cuts out exactly the size the program needs, and leaves the rest as a smaller hole. When a program finishes, its block becomes a hole and joins the holes next to it."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Memory has five free holes, in this order: 100 KB, 500 KB, 200 KB, 300 KB and 600 KB. Four programs ask for memory, one after another: P1 needs 212 KB, P2 needs 417 KB, P3 needs 112 KB and P4 needs 426 KB. Each program takes the first hole that is big enough.",
          "**P1 (212 KB)** goes into the 500 KB hole. A hole of 288 KB is left.",
          "**P2 (417 KB)** goes into the 600 KB hole. A hole of 183 KB is left.",
          "**P3 (112 KB)** goes into the 288 KB hole. A hole of 176 KB is left.",
          "**P4 (426 KB)** looks at the holes 100, 176, 200, 300 and 183. None is big enough, so P4 must wait.",
          "Together, these holes are 959 KB, more than twice what P4 needs. But they are in five separate pieces. This is called external fragmentation."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Old systems like IBM OS/360 MVT used variable partitions. **Linux** and **Windows** use paging for programs, so this does not happen to program memory. But the kernel’s own memory, and the heap inside a program (where malloc gets memory), have the same problem of holes."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Contiguous allocation** with variable partitions. Press **Play** and watch each hole split into a used block and a smaller hole."
        ]
      }
    ],
    "summary": [
      "Variable partitioning gives each program exactly what it needs. Nothing is wasted inside, but free space breaks into small holes."
    ]
  },
  {
    "topicId": "m08-first-fit",
    "intro": "First Fit is a way to choose a free hole for a new program. The operating system checks the holes from the start of memory and takes the first one that is big enough.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of looking for a parking space on a street. You drive from the start of the street and park in the first space that is big enough for your car. You do not drive to the end to compare all the spaces.",
          "First Fit is fast, because it stops searching as soon as it finds a hole."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The operating system goes through the list of holes from the beginning. For each hole, it asks: is it big enough? At the first “yes”, it puts the program there, and the rest of the hole stays free."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Memory has five free holes, in this order: 100 KB, 500 KB, 200 KB, 300 KB and 600 KB. Four programs ask for memory, one after another: P1 needs 212 KB, P2 needs 417 KB, P3 needs 112 KB and P4 needs 426 KB.",
          "**P1 (212 KB).** 100 is too small. 500 is big enough, so P1 goes there. 288 KB is left.",
          "**P2 (417 KB).** 100, 288, 200 and 300 are too small. 600 is big enough. 183 KB is left.",
          "**P3 (112 KB).** 100 is too small. 288 is big enough. 176 KB is left.",
          "**P4 (426 KB).** No hole is big enough (100, 176, 200, 300, 183), so P4 must wait."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "The heap allocator inside programs (malloc) uses ideas like First Fit to choose a free piece. The **Linux** kernel and **Windows** kernel use other methods for their own memory, like the buddy system on Linux and free page lists on Windows."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Contiguous allocation** with **First Fit**. Press **Play** and watch the search go through the holes from the start and stop at the first one that fits."
        ]
      }
    ],
    "summary": [
      "First Fit takes the first hole that is big enough. It is fast and simple."
    ]
  },
  {
    "topicId": "m08-best-fit",
    "intro": "Best Fit is a way to choose a free hole for a new program. The operating system checks all the holes and takes the smallest one that is still big enough.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of packing a gift. You look at all your boxes and choose the smallest box that the gift fits into. The big boxes stay free for big gifts later.",
          "Best Fit tries to keep the big holes for big programs, so it wastes less space."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The operating system looks at every hole. From the holes that are big enough, it picks the one with the least space left over. Because it must check every hole, it is slower than First Fit. It also tends to leave very small holes behind, which are often too small to be useful."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Memory has five free holes, in this order: 100 KB, 500 KB, 200 KB, 300 KB and 600 KB. Four programs ask for memory, one after another: P1 needs 212 KB, P2 needs 417 KB, P3 needs 112 KB and P4 needs 426 KB.",
          "**P1 (212 KB).** The holes that fit are 500, 300 and 600. The smallest is 300. 88 KB is left.",
          "**P2 (417 KB).** The holes that fit are 500 and 600. The smallest is 500. 83 KB is left.",
          "**P3 (112 KB).** The holes that fit are 200 and 600. The smallest is 200. 88 KB is left.",
          "**P4 (426 KB).** Only 600 fits. 174 KB is left.",
          "All four programs got memory. With First Fit, P4 had to wait."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "The idea of Best Fit is used in many memory allocators. The **Linux** kernel’s buddy system and the **Windows** kernel’s pool allocator both try to hand out blocks close to the size asked for, so less space is wasted."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Contiguous allocation** with **Best Fit**. Press **Play** and watch each request look at all the holes and choose the tightest one."
        ]
      }
    ],
    "summary": [
      "Best Fit takes the smallest hole that is big enough. It saves big holes for big programs, but it leaves tiny holes."
    ]
  },
  {
    "topicId": "m08-worst-fit",
    "intro": "Worst Fit is a way to choose a free hole for a new program. The operating system takes the biggest hole. The idea is that the part left over will still be big enough to be useful.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of cutting a piece from the biggest cake on the table, so that what is left of it is still a big piece. If you always cut from a small cake, you are left with small crumbs nobody wants.",
          "Worst Fit tries to avoid tiny useless holes. But it quickly uses up the big holes, so a big program may have nowhere to go later."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The operating system looks at every hole and picks the largest one. The program takes the part it needs, and the big rest stays a hole."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Memory has five free holes, in this order: 100 KB, 500 KB, 200 KB, 300 KB and 600 KB. Four programs ask for memory, one after another: P1 needs 212 KB, P2 needs 417 KB, P3 needs 112 KB and P4 needs 426 KB.",
          "**P1 (212 KB).** The biggest hole is 600. 388 KB is left.",
          "**P2 (417 KB).** The biggest hole is now 500. 83 KB is left.",
          "**P3 (112 KB).** The biggest hole is now 388. 276 KB is left.",
          "**P4 (426 KB).** The holes are 100, 83, 200, 300 and 276. None is big enough, so P4 must wait.",
          "Worst Fit used up the 600 KB hole for a small program, so the big program P4 had nowhere to go."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Studies and practice show that Worst Fit usually works worse than First Fit and Best Fit. **Linux** and **Windows** do not use it. It is taught to show why the choice of hole matters."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Contiguous allocation** with **Worst Fit**. Press **Play** and watch each request take the biggest hole, until P4 cannot fit."
        ]
      }
    ],
    "summary": [
      "Worst Fit takes the biggest hole. It avoids tiny holes, but it uses up the big holes too fast."
    ]
  },
  {
    "topicId": "m08-next-fit",
    "intro": "Next Fit is like First Fit, but it does not start searching from the beginning every time. It continues from the place where the last program was put.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a waiter giving tables to guests in a big restaurant. Instead of always starting from the first table at the door, the waiter continues from the last table they gave. This way, the guests are spread around the whole restaurant.",
          "Next Fit spreads programs over all of memory, and it avoids filling the start of memory with many small holes."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The operating system remembers where it stopped last time. For the next program, it starts searching from there. If it reaches the end of memory, it goes back to the beginning and continues until it finds a hole or has checked all of them."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Memory has five free holes, in this order: 100 KB, 500 KB, 200 KB, 300 KB and 600 KB. Four programs ask for memory, one after another: P1 needs 212 KB, P2 needs 417 KB, P3 needs 112 KB and P4 needs 426 KB.",
          "**P1 (212 KB).** The search starts at the beginning. 100 is too small, 500 fits. 288 KB is left, and the search will continue from here.",
          "**P2 (417 KB).** The search continues: 288, 200 and 300 are too small, and 600 fits. 183 KB is left.",
          "**P3 (112 KB).** The search continues from the 183 KB hole, which fits. 71 KB is left.",
          "**P4 (426 KB).** The search checks 71, then goes back to the start: 100, 288, 200 and 300. None fits, so P4 must wait.",
          "P3 went to the end of memory, not to the 288 KB hole at the start that First Fit chose."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Next Fit is mostly taught to compare with First Fit. **Linux** and **Windows** do not use it for program memory. A similar idea, continuing from the last position, is used when searching for free blocks on some disks and in some allocators."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Contiguous allocation** with **Next Fit**. Press **Play** and watch where each search starts. It begins where the previous program was placed."
        ]
      }
    ],
    "summary": [
      "Next Fit continues searching from where the last program was placed, so programs are spread over all of memory."
    ]
  },
  {
    "topicId": "m08-internal-fragmentation",
    "intro": "Internal fragmentation is memory that is wasted inside a block. A program gets a block that is bigger than what it needs, and the extra space inside the block cannot be used by anyone else.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a big box used to send a small phone. The phone takes only a small part of the box. The rest of the box is empty, but you still pay for the whole box, and you cannot put anything else in it.",
          "This happens whenever memory is given in fixed sizes: fixed partitions, pages, or blocks of fixed sizes."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When the operating system can only give out blocks of certain sizes, a program usually gets a block a little bigger than it asked for. The difference is lost. With paging, the waste is only in the last page of each program, so it is less than one page per program."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "Wasted space = block size − size the program needs",
            "meaning": "Example: a 500 KB block for a 212 KB program. 500 − 212 = 288 KB wasted."
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Memory has fixed partitions of 500 KB, 600 KB and 200 KB, among others.",
          "**P1 (212 KB)** gets the 500 KB partition: 288 KB is wasted inside.",
          "**P2 (417 KB)** gets the 600 KB partition: 183 KB is wasted inside.",
          "**P3 (112 KB)** gets the 200 KB partition: 88 KB is wasted inside.",
          "Together, 288 + 183 + 88 = 559 KB is wasted.",
          "**With paging.** A program of 10,000 bytes, with pages of 4,096 bytes, needs 3 pages (12,288 bytes). The last page holds only 10,000 − 8,192 = 1,808 bytes, so 2,288 bytes are wasted. That is much less."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** use pages of 4 KB, so each program wastes less than 4 KB in its last page. Inside the kernel, memory is cut into blocks of fixed sizes, like 512 bytes or 1 KB, so a request of 600 bytes gets a 1 KB block and wastes 424 bytes."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Contiguous allocation** with fixed partitions. Press **Play**. The empty part inside each partition is the internal fragmentation, and the lab adds it up."
        ]
      }
    ],
    "summary": [
      "Internal fragmentation is space wasted inside a block that is bigger than needed. It happens with fixed sizes."
    ]
  },
  {
    "topicId": "m08-external-fragmentation",
    "intro": "External fragmentation means that there is enough free memory in total, but it is broken into small holes that are not next to each other. A new program cannot use it, because it needs one big piece.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a cinema where many single seats are empty, but they are spread across different rows. A family of five wants to sit together. There are more than five empty seats in the cinema, but no five seats next to each other, so the family cannot sit together.",
          "This happens with variable partitions and with any memory that must be in one piece."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When programs finish, their blocks become holes. The holes are between blocks that are still used, so they cannot join together. Over time, memory looks like a mix of used blocks and small holes."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Memory has 1,000 KB. The operating system uses the first 100 KB. Programs arrive: A needs 200, B needs 150, C needs 250, D needs 150 and F needs 150. They fill memory completely.",
          "**B and D finish.** Their blocks become two holes of 150 KB each. So 300 KB is free in total.",
          "**E arrives and needs 250 KB.** 300 KB is free, which is more than enough. But the biggest single hole is only 150 KB. E cannot be loaded.",
          "This is external fragmentation: the free memory is there, but in the wrong shape."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** avoid this for program memory by using paging: any free frame can be used, so the pieces do not need to be next to each other. But the kernel sometimes needs physically contiguous memory, for example for some device buffers. Linux fights fragmentation by moving pages around to make free blocks bigger (this is called memory compaction)."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Contiguous allocation** with the fragmentation example. Press **Play** and watch B and D leave two separate holes, and E fail even though there is enough free memory."
        ]
      }
    ],
    "summary": [
      "External fragmentation means the free memory is split into holes that are too small, even though there is enough in total."
    ]
  },
  {
    "topicId": "m08-compaction",
    "intro": "Compaction is a fix for external fragmentation. The operating system moves the programs in memory so that they sit next to each other. All the small holes join into one big hole.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a bookshelf with gaps between the books. You push all the books to the left side. Now all the empty space is together on the right, and a big book that did not fit before now fits easily.",
          "Compaction makes the free memory useful again. But moving programs takes time, and it only works if programs can be moved while they run."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The operating system copies each program to a lower address, one after another, so there are no holes between them. Then it updates the program’s base register or page tables, so the program still finds its data. This needs execution-time binding. While the copying happens, the programs that are moved must wait."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "These are the programs from the External Fragmentation page. After B and D finished, memory looks like this: OS 100, A 200, a hole of 150, C 250, a hole of 150, F 150. E needs 250 KB and does not fit.",
          "**Compaction.** C moves down to right after A. F moves down to right after C. Now the memory is: OS 100, A 200, C 250, F 150, and one hole of 300 KB at the end.",
          "**E arrives again (250 KB).** It fits into the 300 KB hole. 50 KB is left.",
          "To do this, 250 + 150 = 400 KB of memory had to be copied."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** has memory compaction: when the kernel needs a large block of contiguous physical memory, it moves pages of programs to other frames to make a free block. You can see it in /proc/vmstat (the compact_ lines). **Windows** does not compact program memory in the same way. Both systems rely on paging, so most of the time, compaction is not needed."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the fragmentation example. Press **Play** until E fails, then watch the compaction step move the blocks together, and E fit into the new big hole."
        ]
      }
    ],
    "summary": [
      "Compaction moves programs together so that the small holes become one big hole. It works, but copying memory takes time."
    ]
  },
  {
    "topicId": "m08-paging",
    "intro": "Paging divides a program’s memory into small pieces of the same size, called pages. RAM is divided into pieces of the same size, called frames. Any page can go into any free frame, so the pages of a program do not need to be next to each other in RAM.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a book that is too big to keep in one place. You tear it into chapters of equal size and put each chapter on any free shelf in the library. You keep a small list that says which chapter is on which shelf. You do not need one long empty shelf for the whole book.",
          "This solves the main problem of contiguous allocation. There is no external fragmentation, because any free frame can be used. The only waste is in the last page of each program."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The size of a page and a frame is the same, usually 4 KB (4,096 bytes). Each program has a page table that says, for every page, which frame it is in.",
          "Every logical address is split into two parts: the page number and the offset (the position inside the page). The MMU looks up the page number in the page table to find the frame, and keeps the same offset. A page that is not in RAM yet is marked as not present."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "Page = address ÷ page size, offset = what is left over",
            "meaning": "Example: 5,000 ÷ 4,096 = 1, with 904 left over. Page 1, offset 904."
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A program is 10,000 bytes, and pages are 4,096 bytes.",
          "**How many pages?** 10,000 ÷ 4,096 = 2.44, so the program needs 3 pages. The last page holds only 1,808 bytes.",
          "**Where do they go?** The free frames in RAM are 2, 7 and 9. Page 0 goes into frame 7, page 1 into frame 2 and page 2 into frame 9. They are not next to each other, and that is fine.",
          "**Reading address 5,000.** 5,000 ÷ 4,096 = 1, with 904 left over. So it is page 1, offset 904. Page 1 is in frame 2. The physical address is 2 × 4,096 + 904 = 9,096."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** both use paging on all normal computers. Pages are 4 KB, and both can also use large pages of 2 MB to make big programs faster. In Linux, getconf PAGESIZE shows the page size. In Windows, large pages need a special permission (“Lock pages in memory”)."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the address translation view. Press **Play** and follow each address as it is split into page and offset, the page is looked up, and the frame and offset make the physical address."
        ]
      }
    ],
    "summary": [
      "Paging cuts programs into equal pages and RAM into equal frames. Any page can go into any frame, so there is no external fragmentation."
    ]
  },
  {
    "topicId": "m08-page-tables",
    "intro": "A page table is a list that the hardware uses to find where each page of a program is in RAM. Every program has its own page table. Each line of the table is for one page and says which frame holds it, plus a few permission bits.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of the index at the end of a book. You want chapter 12. The index tells you it starts on page 340. Without the index, you would have to look through the whole book.",
          "The page table is the index for a program’s memory. Because every program has its own table, the same page number in two programs can point to two different frames."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each line of the page table, called an entry, holds the frame number and some bits. The present bit says if the page is in RAM. Other bits say if the page can be written, if normal programs can use it or only the kernel, and if it can run as code. The CPU also sets an accessed bit when the page is used and a dirty bit when it is written.",
          "When the operating system switches to another program, it tells the CPU where that program’s page table is. On x86 computers, this is the CR3 register."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A program has 4 pages. Its page table says: page 0 is in frame 7, page 1 is in frame 2, page 2 is not in RAM (present bit is 0), and page 3 is in frame 9, read-only.",
          "**Reading page 1.** The entry says frame 2, so the read goes to frame 2.",
          "**Reading page 2.** The present bit is 0, so the CPU stops and asks the operating system to bring the page into RAM first. This is a page fault.",
          "**Writing page 3.** The page is read-only, so the write is stopped. This is a protection fault.",
          "**How big is a page table?** With 32-bit addresses and 4 KB pages, a program has about 1 million pages. With 4 bytes per entry, its table needs 4 MB. With 64-bit addresses, a simple table would be far too big, so real systems use tables in several levels."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** give every program its own page tables, in the x86-64 format: four levels of tables, each table one page of 512 entries. When they switch between programs, they load the new program’s table address into CR3. In Linux, /proc/PID/pagemap shows which pages of a program are in RAM."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the address translation view. The page table panel shows each page’s entry and its bits. Press **Play** and watch entries change from not present to present when a page is loaded."
        ]
      }
    ],
    "summary": [
      "A page table says where each page of a program is in RAM, and what the program may do with it."
    ]
  },
  {
    "topicId": "m08-multilevel-page-tables",
    "intro": "A multilevel page table splits one huge page table into several levels of small tables. The operating system only creates the small tables for the parts of memory that a program really uses. This saves a lot of memory.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a phone book for a whole country. Instead of one giant book, there is a small book that lists the cities. Each city has its own smaller book of streets, and each street has a short list of houses. If nobody lives in a city, it does not need a book at all.",
          "A 64-bit program could use a huge address space, but it really uses only a few small parts of it: some code at the bottom, a heap and a stack at the top. Multilevel tables only pay for those parts."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "On x86-64, an address is split into five parts: four parts of 9 bits each, and an offset of 12 bits. The first 9 bits choose an entry in the top table. That entry points to a table of the next level. The next 9 bits choose an entry there, and so on, four times. The last table gives the frame, and the offset gives the position in the frame.",
          "Each table has 512 entries of 8 bytes, which is exactly 4 KB, one page. If a part of the address space is not used, its entry in the higher table is empty, and no lower tables exist for it."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A program uses 48-bit addresses with pages of 4 KB. That is 2^36 pages, about 68 billion.",
          "**A flat table.** With 8 bytes for every page, one flat table would need 512 GB for every program. That is impossible.",
          "**A multilevel table.** The program uses only its code and heap at the bottom, and its libraries and stack at the top. It needs one top table, and a few tables in each lower level for these two areas. That is less than 10 tables of 4 KB each, so under 40 KB in total.",
          "**The cost.** To translate one address, the CPU must read four tables, one after another. That is why the TLB, a cache of recent translations, is so important."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** use four levels on x86-64 (PML4, PDPT, PD and PT). Newer CPUs support a fifth level for 57-bit addresses, and Linux can use it on large servers. A program on Linux uses up to 128 TB of address space, but its page tables are usually only a few hundred KB."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Multilevel page tables**. The 3D view shows the four levels as layers, and the 2D view shows them as a tree. Step through the pages the program uses and see which tables exist and which entries are used."
        ]
      }
    ],
    "summary": [
      "Multilevel page tables split the table into small tables in levels, and create only the tables a program really needs."
    ]
  },
  {
    "topicId": "m08-hashed-page-tables",
    "intro": "A hashed page table finds a page’s frame with a hash: a quick calculation that turns the page number into a bucket number. The entries for that page are kept in that bucket. This is useful when the address space is very large and used only in a few places.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a cloakroom at a theatre. You give your coat, and the attendant hangs it on hook number (your ticket number ÷ 10, the remainder). Later, they go straight to that hook, and look only through the few coats hanging there to find yours.",
          "A hashed table does not need one line for every possible page. It only stores the pages that are really used."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The page number goes into a hash function, which gives a bucket number. Each bucket holds a short list of entries. Each entry says: this page number is in this frame. The hardware or the operating system searches the list in that bucket for the right page number. When two pages land in the same bucket, it is called a collision, and they share the list."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The hash function is: bucket = page number ÷ 8, the remainder. So there are 8 buckets, 0 to 7.",
          "**Page 21 is in frame 4.** 21 ÷ 8 = 2, remainder 5. So the entry “page 21 → frame 4” goes into bucket 5.",
          "**Page 13 is in frame 9.** 13 ÷ 8 = 1, remainder 5. It also goes into bucket 5. This is a collision, so bucket 5 now has a list of two entries.",
          "**Finding page 13.** The hash gives bucket 5. The list starts with page 21, which is not it. The next entry is page 13 → frame 9. Found."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "IBM POWER computers use a hashed page table, and **Linux** used it on POWER for many years (newer POWER chips can also use a tree format). **Linux** and **Windows** on normal x86 computers do not use hashed page tables. They use multilevel tables."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Hashed page table**. Press **Play** and watch each page number be hashed to a bucket, and the bucket’s list be searched. You also see collisions, where two pages share one bucket."
        ]
      }
    ],
    "summary": [
      "A hashed page table uses a hash of the page number to find a short list of entries, so it stores only the pages that are used."
    ]
  },
  {
    "topicId": "m08-inverted-page-tables",
    "intro": "An inverted page table has one entry for every frame of RAM, instead of one entry for every page of every program. Each entry says which program and which page are in that frame. So there is only one table for the whole computer.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a parking garage. A normal page table is like every driver carrying a note that says where their car is parked. An inverted table is like the garage keeping one list: space 1 has car A, space 2 has car B, and so on. The list is as long as the number of spaces, no matter how many drivers there are.",
          "The table’s size depends only on how much RAM there is, not on how many programs are running or how big they are."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each entry holds a process ID (which program) and a page number. To translate an address, the system must find the entry with this process ID and this page number. The number of that entry is the frame. Searching the whole table would be slow, so a hash is used to jump close to the right entry.",
          "A problem is sharing: if two programs share the same frame, one entry cannot easily say both."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "RAM has 16 GB, and frames are 4 KB, so there are about 4 million frames. The inverted table has about 4 million entries, whether 5 or 500 programs are running.",
          "**A small part of the table.** Frame 0 holds (program A, page 3). Frame 1 holds (program B, page 3). Frame 2 holds (program A, page 7).",
          "**Program A reads its page 7.** The system looks for the entry (A, 7). It is entry number 2, so the page is in frame 2.",
          "**Program B reads its page 7.** There is no entry (B, 7), so the page is not in RAM. This is a page fault."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Older 64-bit chips like the PowerPC and Intel Itanium (IA-64) used inverted or hashed tables. **Linux** and **Windows** on x86-64 do not use inverted page tables for translation. They use multilevel tables. But both keep a list with one record for every frame (struct page in Linux, the PFN database in Windows) to know who uses each frame."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Inverted page table**. Press **Play** and watch each (program, page) pair be hashed, and the chain of frame entries be followed until the right one is found."
        ]
      }
    ],
    "summary": [
      "An inverted page table has one entry per frame of RAM, saying which program and page is in it. Its size depends only on the size of RAM."
    ]
  },
  {
    "topicId": "m08-segmentation",
    "intro": "Segmentation divides a program into parts that have a meaning, like code, data and stack. Each part is called a segment and can have a different size. An address is then given as two numbers: which segment, and the position inside it.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a school bag with separate pockets: one for books, one for pens, one for lunch. You say “the second pen in the pen pocket”, not “the 17th thing in the bag”. Each pocket can be a different size.",
          "Segmentation matches how people think about a program. Each segment can also have its own protection. For example, the code segment can be read-only."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each segment has a base (where it starts in memory) and a limit (how long it is). These are kept in a segment table. When a program uses (segment, offset), the hardware checks that the offset is smaller than the limit, and then adds the base. If the offset is too big, the access is stopped.",
          "Because segments have different sizes and must each be in one piece, segmentation has the same problem as variable partitions: external fragmentation."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "Address = segment base + offset (only if offset < limit)",
            "meaning": "Example: base 4,300, offset 53, limit 1,100. 4,300 + 53 = 4,353."
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A program has three segments. Segment 0 (code) has base 1,400 and limit 1,000. Segment 1 (data) has base 6,300 and limit 400. Segment 2 (stack) has base 4,300 and limit 1,100.",
          "**Reading (segment 2, offset 53).** 53 is smaller than 1,100, so it is allowed. The address is 4,300 + 53 = 4,353.",
          "**Reading (segment 1, offset 300).** 300 is smaller than 400. The address is 6,300 + 300 = 6,600.",
          "**Reading (segment 1, offset 500).** 500 is not smaller than 400, so the hardware stops the access."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On 32-bit x86, the CPU had real segments, but **Linux** and **Windows** set them all to start at 0 and cover all of memory, so paging did all the work. On 64-bit x86, segments are mostly gone. Only two are still used: Linux uses FS to find the data of the current thread, and Windows uses GS to find the thread’s TEB (Thread Environment Block)."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Segmentation (+ paging)**. Press **Play** and watch each instruction choose a segment, add the segment’s base to the offset, and check the limit. The later steps show how Linux and Windows still use FS and GS on 64-bit computers."
        ]
      }
    ],
    "summary": [
      "Segmentation divides a program into meaningful parts of different sizes. The address is the segment’s base plus the offset, checked against its limit."
    ]
  },
  {
    "topicId": "m08-segmentation-paging",
    "intro": "Segmentation with paging uses both ideas, one after the other. First, the segment’s base is added to the offset. This gives a linear address. Then paging turns the linear address into a physical address.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of finding a book in a big library. First you go to the right section, like “history” (the segment). Inside the section, the books are on shelves that can be anywhere in the building, and a list tells you which shelf (the page table).",
          "Segments give a program meaningful parts with their own protection. Paging removes the problem of external fragmentation, because the pages of a segment can be in any frames."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When the program uses an address, the CPU first finds the segment, checks the limit and adds the base. The result is the linear address. Then the MMU splits the linear address into a page number and an offset, looks up the page table and builds the physical address."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A segment has base 4,000,000. The program reads offset 500 in this segment. Pages are 4,096 bytes.",
          "**Step 1: segmentation.** 4,000,000 + 500 = 4,000,500. This is the linear address.",
          "**Step 2: page and offset.** 4,000,500 ÷ 4,096 = 976, with 2,804 left over. So it is page 976, offset 2,804.",
          "**Step 3: paging.** The page table says that page 976 is in frame 33. The physical address is 33 × 4,096 + 2,804 = 137,972."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "The Intel 32-bit x86 CPUs were built for segmentation with paging. But **Linux** and **Windows** set every segment base to 0, so the linear address was the same as the offset, and only paging was really used. On 64-bit x86, the CPU ignores most segment bases. Only FS and GS still add a base, which Linux and Windows use for each thread’s own data."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Segmentation (+ paging)**. Each step shows the selector, the segment base, the linear address, and then paging turning it into the physical address."
        ]
      }
    ],
    "summary": [
      "Segmentation with paging first adds the segment base to get a linear address, and then paging turns it into a physical address."
    ]
  },
  {
    "topicId": "m08-tlb",
    "intro": "The TLB (Translation Lookaside Buffer) is a small, very fast memory inside the CPU that remembers recent address translations. If the translation is in the TLB, the CPU does not have to read the page tables in RAM.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of calling a friend. The first time, you look up their number in a thick phone book, which takes time. Then you save it in your phone’s favourites. The next time, you find it in a second.",
          "Reading the page tables takes four extra trips to memory on x86-64. Doing that for every single access would make the computer very slow. The TLB avoids it almost every time."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When the CPU needs to translate an address, it first looks in the TLB. If the page is there, it is a TLB hit, and the frame is known at once. If not, it is a TLB miss: the MMU reads the page tables, finds the frame, and saves the translation in the TLB for next time. The TLB is small, so when it is full, an old entry is replaced.",
          "When the operating system switches to another program, the old translations are wrong for the new program. Modern CPUs tag each TLB entry with a program number, so the TLB does not have to be emptied at every switch."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "Average time = hit rate × hit time + miss rate × miss time",
            "meaning": "Example: 0.99 × 81 + 0.01 × 401 = 84.2 nanoseconds."
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Reading the TLB takes 1 nanosecond. Reading RAM takes 80 nanoseconds. A TLB miss needs 4 extra reads of RAM for the four levels of page tables.",
          "**TLB hit.** 1 + 80 = 81 nanoseconds (the TLB, then the data).",
          "**TLB miss.** 1 + 4 × 80 + 80 = 401 nanoseconds (the TLB, four tables, then the data).",
          "**On average.** If 99 out of 100 accesses are hits: 0.99 × 81 + 0.01 × 401 = 80.19 + 4.01 = 84.2 nanoseconds. Almost as fast as having no translation at all."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** both use the PCID feature of x86-64 CPUs, which tags TLB entries with a program number, so switching programs does not empty the TLB. When a page is moved or freed, the kernel must remove its old TLB entry. On computers with many cores, it must tell the other cores to do the same."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the address translation view. The lab’s TLB has 4 entries. Press **Play** and watch the first access to a page miss and walk the page tables, and the next access to the same page hit in the TLB."
        ]
      }
    ],
    "summary": [
      "The TLB remembers recent translations, so most memory accesses do not need to read the page tables."
    ]
  },
  {
    "topicId": "m08-address-translation",
    "intro": "Address translation is the whole path from a logical address that a program uses to the physical address in RAM. It uses the TLB, the page tables and, sometimes, the operating system, when a page is not in RAM.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of sending a letter to a friend who moves around. First you check your own notebook for their latest address (the TLB). If it is not there, you call their family to ask (the page tables). If even the family does not know, someone has to go and find your friend (the operating system handles a page fault).",
          "Every single memory access of every program goes through this path. It must be correct, so programs stay apart, and it must be fast."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "First, the address is split into a page number and an offset. Then the CPU looks up the page in the TLB. On a hit, it has the frame. On a miss, the MMU walks the page tables. If the page table says the page is present, the MMU gets the frame and saves it in the TLB. If the page is not present, the CPU stops and the operating system loads the page into a free frame, updates the page table, and the access is tried again. At the end, frame × page size + offset gives the physical address."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Pages are 4,096 bytes. A program reads address 20,500.",
          "**Step 1: split.** 20,500 ÷ 4,096 = 5, with 20 left over. So it is page 5, offset 20.",
          "**Step 2: TLB.** Page 5 is not in the TLB. It is a miss.",
          "**Step 3: page tables.** The page table says that page 5 is in frame 3. This is saved in the TLB.",
          "**Step 4: physical address.** 3 × 4,096 + 20 = 12,308. RAM is read at 12,308.",
          "**The next read of page 5** finds frame 3 in the TLB right away, without reading the page tables."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** use the same x86-64 hardware for this: the TLB and four levels of page tables. The difference is in the software that runs on a page fault. Both decide which frame to use, read the page from the file or from the swap space if needed, and update the page table. Linux calls this code the page fault handler (handle_mm_fault), and Windows calls it the memory manager’s fault handler (MmAccessFault)."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the address translation view. Press **Play** and follow each address through every step: the split, the TLB, the four-level page table walk, a page fault when a page is missing, and the final physical address."
        ]
      }
    ],
    "summary": [
      "Address translation goes from the logical address to the physical address through the TLB, the page tables and, when a page is missing, the operating system."
    ]
  },
  {
    "topicId": "m08-swapping",
    "intro": "Swapping means moving a whole program out of RAM to the disk, to make room for another program, and later moving it back. The place on the disk where it is kept is called the backing store.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a small desk. You are working on several projects, but only a few folders fit on the desk. When a new project arrives, you put a folder you are not using right now into the cabinet. When you need it again, you take it back out, maybe putting it in a different spot on the desk.",
          "Swapping lets more programs exist than can fit in RAM at the same time. But copying a whole program to the disk and back is very slow."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When memory is full and a new program needs room, the operating system picks a program that is not running, often one that is waiting for something. It copies the program’s whole memory to the backing store and frees its RAM. Later, when that program can run again, it is copied back. It may come back to a different place in RAM, so its addresses must be translated by the hardware."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "RAM has room for three programs of 20 KB each, and P1, P2 and P3 fill it.",
          "**P4 arrives** and needs 20 KB, but there is no free space.",
          "**Swap out.** P2 is waiting for the disk, so it cannot run anyway. The operating system copies P2’s whole 20 KB to the backing store. P4 is loaded into the free space.",
          "**P1 finishes.** Its space is now free.",
          "**Swap in.** P2’s disk read is done, so it can run again. Its image is copied back into P1’s old place, not its own old place. Because the hardware translates its addresses, P2 continues from where it stopped."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** do not swap whole programs. They move single pages to the disk instead, which is much faster and more flexible. The disk area for this is the swap partition or swap file on Linux, and pagefile.sys on Windows. Windows can still “swap out” a program that has been idle for a long time by moving all its pages out. Phones (Android and iOS) usually close background apps instead of swapping them."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Swapping**. Press **Play** and watch P2 be copied to the backing store, P4 take its place, and P2 come back into a different place in memory."
        ]
      }
    ],
    "summary": [
      "Swapping moves whole programs between RAM and the disk to make room. It is slow, so modern systems move single pages instead."
    ]
  },
  {
    "topicId": "m08-buddy-slab",
    "intro": "The buddy system and the slab allocator are two ways the Linux kernel hands out its own memory. The buddy system gives out whole pages in groups of 1, 2, 4, 8 and so on. The slab allocator cuts pages into many small objects of the same size, for the kernel’s small data.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a bakery that sells bread in whole loaves, half loaves and quarter loaves. If you want a quarter, they cut a loaf in half, then cut one half in half again. When the pieces come back, they can join them into a whole loaf again. That is the buddy system.",
          "Now think of an egg box. Every egg has its own place of the same size, so putting an egg in or taking one out is instant. That is the slab allocator, for the many small things the kernel keeps, like records of open files."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "**Buddy system.** Free memory is kept in blocks of 1, 2, 4, 8, 16 pages and so on. For a request, the kernel takes the smallest free block that is big enough. If it is too big, it cuts it into two halves, called buddies, again and again, until the size is right. When a block is freed and its buddy is also free, they join back into a bigger block.",
          "**Slab allocator.** For each common size, like 512 bytes or 1 KB, the kernel keeps a cache. Each cache takes whole pages from the buddy system and cuts them into equal objects. When a page has no objects in use any more, it goes back to the buddy system."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The memory zone has 16 free pages, as one block of 16.",
          "**Someone asks for 1 page.** 16 is split into 8 and 8. One 8 is split into 4 and 4. One 4 is split into 2 and 2. One 2 is split into 1 and 1. One page is handed out. Free blocks left: 8, 4, 2 and 1.",
          "**That page is freed.** Its buddy (the other 1) is free, so they join into 2. That 2’s buddy is free, so they join into 4, then 8, then 16 again.",
          "**The kernel needs objects of 1 KB.** The 1 KB cache takes one page (4 KB) and cuts it into 4 objects. The first two requests get objects 1 and 2 of that page, with no searching at all."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** uses the buddy system for pages and the SLUB allocator for small objects. /proc/buddyinfo shows the free blocks of each size, and slabtop shows the object caches. **Windows** does not use a buddy system. It keeps free pages on lists, and a special thread fills them with zeros ahead of time. Small kernel objects in Windows come from the kernel pool, where each piece has a four-letter tag that tools like poolmon show."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the kernel allocator view. Press **Play** and watch Linux split and join buddy blocks and fill slab pages with objects. Switch to Windows to see free and zeroed page lists and the pool instead."
        ]
      }
    ],
    "summary": [
      "The buddy system hands out pages in blocks of 1, 2, 4, 8 and joins them back. The slab allocator cuts pages into small equal objects for the kernel."
    ]
  },
]);
