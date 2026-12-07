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
]);
