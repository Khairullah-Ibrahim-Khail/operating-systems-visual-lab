import { collect } from './build';
import type { Lesson } from '../lesson.types';

/** Module 9, Virtual Memory. Simple English; every topic says what its lab shows. */
export const m09 = collect(<Lesson[]>[
  {
    "topicId": "m09-fundamentals",
    "intro": "Virtual memory lets a program use more memory than the computer really has in RAM. Each program sees a big, private space of addresses. Only the parts it is using right now are in RAM. The rest waits on the disk until it is needed.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a big library with a small reading table. You cannot put all the library’s books on your table. But you only read a few books at a time. The librarian brings the books you ask for, and takes back the ones you are not using. You feel like you have the whole library, even though your table is small.",
          "Virtual memory works the same way. RAM is the table, and the disk is the library. Programs can be bigger than RAM, more programs can run at the same time, and each program is kept apart from the others."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each program has its own page table. For every page, the table says where the page really is: in a frame of RAM, on the disk, or nowhere yet (not used). When the program uses a page that is in RAM, it runs at full speed. When it uses a page that is on the disk, the CPU stops it, the operating system reads the page into RAM, and then the program continues. This is called a page fault.",
          "Because each program has its own table, two programs can use the same addresses and still never see each other’s data."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A computer has 16 GB of RAM. Three programs are open: a web browser that has 6 GB of pages, a photo editor with 8 GB and a game with 7 GB. Together, that is 21 GB, more than the 16 GB of RAM.",
          "**What is in RAM?** Only the pages the programs are using right now. The browser tabs you have not looked at for a while, and the photo editor’s old undo steps, can wait on the disk.",
          "**What happens when you open an old tab?** Its pages are not in RAM. Each page you touch causes a page fault, and the operating system reads it from the disk. The tab opens a little more slowly, and then it works normally.",
          "Each program believes it has its own huge memory. In reality, they share 16 GB, and the disk holds what does not fit."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** both use virtual memory, with page tables in the x86-64 format. On a 64-bit computer, each program gets 128 TB of addresses. Pages that do not fit in RAM go to the swap partition or swap file on Linux, and to pagefile.sys on Windows. In Linux, the file /proc/PID/maps shows a program’s address space. In Windows, the free tool VMMap shows it."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Fundamentals** with **Virtual memory basics**. Programs A and B use the same addresses. Press **Play** and see one page in RAM, one page on the disk, and one address that is not used at all."
        ]
      }
    ],
    "summary": [
      "Virtual memory gives each program a big private address space. Only the pages in use are in RAM, and the rest waits on the disk."
    ]
  },
  {
    "topicId": "m09-demand-paging",
    "intro": "Demand paging means that a page is loaded into RAM only when the program really uses it for the first time. When a program starts, almost none of its pages are in RAM. They come in one by one, on demand.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a restaurant that cooks each dish only when a customer orders it. It does not cook the whole menu in the morning, just in case. This saves food and time, because many dishes are never ordered.",
          "Programs are the same. A big program has many parts, like menus, help pages and rare features, that you may never use in this session. With demand paging, those parts never take up space in RAM, and the program starts faster."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When the program starts, the operating system creates its page table, but marks the pages as not present. The first time the program touches a page, the CPU finds that the page is not present and raises a page fault. The operating system then finds a free frame, reads the page from the program file or from the disk, marks it as present, and lets the program continue from the same instruction."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A program file has 100 pages. You open the program and use only its main window.",
          "**Starting.** No pages are loaded yet. The first instruction causes a page fault, and the first page of code is read.",
          "**Using the main window.** Each new part of the code or data you touch causes one page fault and is loaded. In the end, the program uses 20 of its 100 pages.",
          "**Result.** Only 20 pages take up RAM, instead of 100. The other 80 pages were never read from the disk at all."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** both use demand paging for programs, libraries and files. When you start a program, they map its file into memory, and pages are read only when they are first used. Pages for new memory, like the heap, are not even read from the disk: the first touch gets a fresh page filled with zeros."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the address translation view. Press **Play** and watch the program touch its pages. The first touch of each page causes a page fault and brings it into a frame. After that, the same page is used without a fault."
        ]
      }
    ],
    "summary": [
      "Demand paging loads a page only when the program first uses it, so pages that are never used are never loaded."
    ]
  },
  {
    "topicId": "m09-page-faults",
    "intro": "A page fault happens when a program uses a page that is not in RAM right now. The CPU cannot continue, so it stops the program and asks the operating system to fix the problem. A page fault is not an error. It is a normal part of virtual memory.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of reading a book where some chapters are kept in another room. You turn the page and find a note: “this chapter is in the other room”. You stop reading, someone brings the chapter, and then you continue from the same line.",
          "Page faults let programs start before all their pages are in RAM, and let pages wait on the disk when RAM is full. But each fault costs time, so having too many faults makes the computer slow."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "There are three kinds of page faults. A minor (soft) fault is when the page is already in RAM, for example because another program uses it, and it only needs to be added to the page table. This is fast. A major (hard) fault is when the page must be read from the disk. This is slow. An invalid fault is when the address is not part of the program at all. Then the program is stopped with an error."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "Average time = (1 − p) × memory time + p × fault time",
            "meaning": "p is how often a fault happens. Example: p = 0.001, memory 100, fault 100,000. 99.9 + 100 = about 200 nanoseconds."
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Reading RAM takes about 100 nanoseconds. Handling a major fault with an SSD takes about 100,000 nanoseconds (0.1 milliseconds).",
          "**No faults.** Every access takes 100 nanoseconds.",
          "**One fault every 1,000 accesses.** The average is 0.999 × 100 + 0.001 × 100,000 = 99.9 + 100 = about 200 nanoseconds. The program is already two times slower.",
          "**One fault every 100 accesses.** The average is 0.99 × 100 + 0.01 × 100,000 = 99 + 1,000 = about 1,100 nanoseconds. The program is 11 times slower.",
          "Even a small number of major faults makes a big difference. That is why the operating system tries hard to keep the right pages in RAM."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "In **Linux**, the command ps -o min_flt,maj_flt -p PID shows how many minor and major faults a program has had. An invalid fault ends the program with “segmentation fault”. In **Windows**, Task Manager can show the page fault count of each program, and Resource Monitor shows “hard faults” per second. An invalid fault is an “access violation”."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the address translation view at a page fault. You see the page table entry with the present bit set to 0, the CPU stop, and the operating system load the page."
        ]
      }
    ],
    "summary": [
      "A page fault happens when a program uses a page that is not in RAM. A minor fault is fast, but a major fault needs the disk and is slow."
    ]
  },
  {
    "topicId": "m09-page-fault-handling",
    "intro": "Page fault handling is the list of steps the operating system follows when a page fault happens. At the end, the page is in RAM, the page table is updated, and the program continues as if nothing happened.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a library helpdesk. You ask for a book that is not on the shelf. The librarian checks that the book really belongs to the library, finds a free space on the shelf (or takes back an old book nobody is reading), brings the book from the storage room, writes down where it is now, and hands it to you.",
          "The program never sees any of these steps. It just continues."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "**1.** The CPU finds that the page is not present and stops the program. It tells the operating system which address caused the fault.",
          "**2.** The operating system checks if the address is valid for this program. If not, it ends the program with an error.",
          "**3.** It finds a free frame. If there is none, it chooses a page to remove from RAM (if that page was changed, it is first written to the disk).",
          "**4.** It reads the needed page from the disk into the frame. While it waits, other programs can use the CPU.",
          "**5.** It updates the page table: the page is now present, in this frame.",
          "**6.** It restarts the same instruction. This time, the page is there, and the program continues."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A program reads its page 5, which is on the disk. RAM is full.",
          "**Steps 1 and 2.** The CPU stops. The operating system checks: page 5 is part of the program, so this is a real page fault, not an error.",
          "**Step 3.** There is no free frame. The operating system chooses page 2 of another program, which has not been used for a long time. Page 2 was changed, so it is written to the disk first. Its frame, frame 8, is now free.",
          "**Step 4.** Page 5 is read from the disk into frame 8. Meanwhile, another program runs.",
          "**Steps 5 and 6.** The page table says “page 5 is in frame 8”. The program runs the same instruction again, and this time it works."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "In **Linux**, the page fault code starts in the function handle_mm_fault. It also handles copy-on-write and reading pages of files. In **Windows**, the code is in the memory manager’s function MmAccessFault. A fault on a page that is still in RAM on the “standby list” is a soft fault, with no disk read at all."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the address translation view at a page fault. Press **Play** and follow each step: the fault, the search for a frame, the removal of an old page if needed, the load, the new page table entry and the repeated access."
        ]
      }
    ],
    "summary": [
      "When a page fault happens, the operating system checks the address, finds a frame, loads the page, updates the page table and runs the instruction again."
    ]
  },
  {
    "topicId": "m09-copy-on-write",
    "intro": "Copy-on-write means that two programs share the same pages for as long as they only read them. A private copy of a page is made only when one of them writes to it. This saves a lot of time and memory.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of two students who get the same notes from a teacher. Instead of photocopying the whole notebook for both, they share one copy. Only when one student wants to write in a page does that student get a copy of just that page, to write on.",
          "When a program creates a copy of itself, most of its pages are never changed by the copy. Copying them all would waste time and RAM."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When a program is copied, the operating system does not copy its memory. It only copies the page table, so both programs point to the same frames. It marks those pages as read-only in both programs. When one of them tries to write, the CPU raises a fault. The operating system then copies just that one page into a new frame, gives the copy to the writer, and makes it writable. The other program keeps the original."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A program has 1,000 pages. It creates a child program, which is a copy of itself.",
          "**Right after the copy.** Both programs share all 1,000 frames. No page was copied, so the copy was almost instant.",
          "**The child writes to page 7.** The page is read-only, so a fault happens. The operating system copies page 7 into a new frame and gives it to the child. Now the child has its own page 7, and the parent still has the original.",
          "**The child starts a new program.** Its old pages are thrown away. In the end, only 1 page out of 1,000 was ever copied."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "In **Linux**, the fork() system call uses copy-on-write: the parent and the child share all their pages until one of them writes. **Windows** has no fork for normal programs. It uses copy-on-write for the data pages of DLLs (shared libraries): many programs share one copy of a DLL’s data, and a program that writes to it gets its own copy of that page."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Copy-on-write & mapped files**. Press **Play** and watch two programs share the same frames, and see a write create a private copy for only one of them. You can switch between Linux and Windows."
        ]
      }
    ],
    "summary": [
      "Copy-on-write lets programs share pages until one of them writes. Only then is that one page copied."
    ]
  },
  {
    "topicId": "m09-memory-mapped-files",
    "intro": "A memory-mapped file is a file that a program uses as if it were memory. Instead of calling read and write, the program just reads and writes addresses, and the operating system moves the file’s pages between the disk and RAM.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a big map on a wall. Instead of asking someone to read you the part you need, you just walk to the wall and look. If you draw on the map, everyone who looks at the wall sees your drawing.",
          "Memory-mapped files are simple to use and fast. Many programs can map the same file and share the same pages in RAM."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The program asks the operating system to map a file into its address space. The operating system only creates page table entries. Nothing is read yet. When the program touches a page of the file, a page fault brings that part of the file into RAM. If another program maps the same file, it gets the same frames, so the file is in RAM only once.",
          "When the program writes, the page is marked as changed (dirty). Later, the operating system writes the changed pages back to the file. A program can also map a file privately: then its writes create private copies, and the file does not change."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A file data.bin has 4 pages. Program A maps it, and then program B maps it too.",
          "**A reads page 0.** It is not in RAM, so a major fault reads it from the disk into a frame.",
          "**B reads page 0.** It is already in RAM, because A loaded it. B gets the same frame, with only a minor fault and no disk read.",
          "**A writes to page 0.** The page in RAM changes, and B sees the change right away, because they share the same frame. The page is now dirty.",
          "**Later.** The operating system writes the dirty page back to data.bin on the disk."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "In **Linux**, the mmap() system call maps a file. MAP_SHARED shares the pages with other programs and the file, and MAP_PRIVATE gives copy-on-write copies. In **Windows**, CreateFileMapping and MapViewOfFile do the same. Both systems also use mapping to load programs and libraries."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Copy-on-write & mapped files** at the mapped-file steps. Press **Play** and watch both programs map the same file, the first access read it from the disk, and the second program get the same frame."
        ]
      }
    ],
    "summary": [
      "A memory-mapped file lets a program use a file like memory. Pages are loaded on use and can be shared between programs."
    ]
  },
  {
    "topicId": "m09-page-replacement",
    "intro": "Page replacement is what the operating system does when RAM is full and a new page must be loaded. It must choose a page that is already in RAM and remove it, to make room. The page it chooses is called the victim.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a small fridge that is full. You bought new milk, so something must come out. If you take out the butter that you use every day, you will need to go back to the shop for it soon. It is better to take out something you will not need for a long time.",
          "A good choice means fewer page faults later. A bad choice means the removed page is needed again soon, and must be read from the disk again."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When a page fault happens and there is no free frame, the operating system picks a victim using a replacement method. If the victim was changed (its dirty bit is set), it is first written to the disk. If it was not changed, it can just be dropped, because an identical copy is already on the disk. Then the new page goes into the freed frame.",
          "There are many methods: FIFO, Optimal, LRU, Second Chance, Clock, LFU and MFU. Each one guesses in a different way which page will not be needed soon."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The program uses its pages in this order: 7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1. There are 3 frames, and they start empty. A “fault” means the page was not in a frame and had to be loaded.",
          "**FIFO** (remove the oldest page) has 15 faults.",
          "**Optimal** (remove the page that will not be used for the longest time) has 9 faults. This is the best possible.",
          "**LRU** (remove the page that was not used for the longest time) has 12 faults.",
          "**Clock** has 14 faults, **LFU** has 13 and **MFU** has 15.",
          "The same pages and the same 3 frames, but the number of faults goes from 9 to 15, only because of the method."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** keeps two lists of pages: active (used recently) and inactive. A background thread called kswapd takes pages from the end of the inactive list when free memory gets low. Newer Linux kernels can use MGLRU, which keeps several generations of pages. **Windows** keeps a working set for each program and trims the oldest pages when memory is low. Trimmed pages first go to the standby list and stay in RAM for a while, so they can come back without a disk read."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Page replacement** in the Linux view. You see the active and inactive lists and how Linux chooses a page to remove. You can also switch to Windows, or to the textbook methods."
        ]
      }
    ],
    "summary": [
      "Page replacement chooses which page to remove when RAM is full. A good choice removes a page that will not be needed soon."
    ]
  },
  {
    "topicId": "m09-fifo",
    "intro": "FIFO (First In, First Out) replacement removes the page that has been in RAM the longest. It does not look at how often or how recently a page was used. It only looks at when the page came in.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a line of people waiting at a door. The person who came first goes out first. It is simple and fair in order, but it does not care who is important.",
          "FIFO is the simplest replacement method. It only needs a list of pages in the order they were loaded."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The operating system keeps the pages in a queue. A new page joins the end of the queue. When a page must be removed, it takes the page at the front, which is the oldest one. The problem is that the oldest page may be one that is used all the time, like an important part of the program."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The program uses its pages in this order: 7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1. There are 3 frames, and they start empty. A “fault” means the page was not in a frame and had to be loaded.",
          "**Pages 7, 0 and 1** fill the three frames: 3 faults.",
          "**Page 2.** The frames are full. The oldest page is 7, so 7 is removed.",
          "**Page 0.** It is in RAM: no fault.",
          "**Page 3.** The oldest page now is 0, so 0 is removed, even though it was just used.",
          "**Page 0.** It was just removed, so it must come back. The oldest page is 1, so 1 is removed.",
          "At the end, FIFO has 15 faults out of 20 pages. Removing page 0 because it was old, even though it was used often, cost extra faults."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** do not use pure FIFO, because it often removes pages that are still in use. But FIFO is part of better methods: Second Chance and Clock are FIFO with one extra check of whether the page was used recently."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Page replacement** with **FIFO** with the same pages and 3 frames. Press **Play** and watch each page come in, and see which page is removed when the frames are full. The counter shows the faults."
        ]
      }
    ],
    "summary": [
      "FIFO removes the page that came into RAM first. It is simple, but it can remove pages that are still used often."
    ]
  },
  {
    "topicId": "m09-optimal",
    "intro": "Optimal replacement removes the page that will not be used for the longest time in the future. It gives the smallest possible number of page faults. But a real computer cannot know the future, so it is used only to compare other methods.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of packing for a trip in a small bag. If you knew exactly what you will need each day, you would leave at home the thing you will need last, or never. That is the perfect choice. In real life, you can only guess.",
          "Optimal tells us the best result possible. If another method gets close to it, we know that method is good."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When a page must be removed, Optimal looks ahead in the list of pages the program will use. For each page in RAM, it finds when that page will be used next. It removes the page whose next use is furthest away, or a page that will never be used again."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The program uses its pages in this order: 7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1. There are 3 frames, and they start empty. A “fault” means the page was not in a frame and had to be loaded.",
          "**Pages 7, 0 and 1** fill the three frames: 3 faults.",
          "**Page 2.** Looking ahead: 0 is used next at step 5, 1 at step 14, and 7 only at step 18. 7 is needed last, so 7 is removed.",
          "**Page 3.** Looking ahead: 0 is used at step 7, 2 at step 9, and 1 at step 14. 1 is removed.",
          "**Page 4.** Looking ahead: 2 is used at step 9, 3 at step 10, and 0 at step 11. 0 is removed.",
          "At the end, Optimal has only 9 faults. No method can do better with 3 frames."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** cannot use Optimal, because they do not know which pages a program will use next. Researchers use it to measure real methods: they record the pages a program uses, run Optimal on the record, and compare."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Page replacement** with **Optimal** with the same pages and 3 frames. Press **Play** and watch each page come in, and see which page is removed when the frames are full. The counter shows the faults. The lab also shows, for each page in RAM, when it will be used next."
        ]
      }
    ],
    "summary": [
      "Optimal removes the page needed furthest in the future. It is the best possible, but it needs to know the future."
    ]
  },
  {
    "topicId": "m09-lru",
    "intro": "LRU (Least Recently Used) replacement removes the page that has not been used for the longest time. The idea is that a page not used for a long time will probably not be needed soon.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of the clothes in your wardrobe. When it is full and you buy a new shirt, you give away the shirt you have not worn for the longest time. The shirts you wore last week, you will probably wear again soon.",
          "LRU uses the past to guess the future, and this guess is usually good, because programs tend to use the same pages again and again for a while."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "For every page in RAM, the operating system needs to know when it was last used. When a page must be removed, it picks the one with the oldest last use. Doing this exactly is expensive, because the time would have to be saved at every single memory access. So real systems use simpler methods that work almost like LRU, using the accessed bit that the CPU sets in the page table."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The program uses its pages in this order: 7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1. There are 3 frames, and they start empty. A “fault” means the page was not in a frame and had to be loaded.",
          "**Pages 7, 0 and 1** fill the three frames: 3 faults.",
          "**Page 2.** 7 was used longest ago, so 7 is removed.",
          "**Page 0.** It is in RAM: no fault.",
          "**Page 3.** The last uses are: 1 at step 3, 2 at step 4, 0 at step 5. 1 was used longest ago, so 1 is removed. FIFO removed 0 here, which was a worse choice.",
          "**Page 4.** The last uses are: 2 at step 4, 3 at step 6, 0 at step 7. 2 is removed.",
          "At the end, LRU has 12 faults. That is better than FIFO (15) and not far from Optimal (9)."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** use methods that work almost like LRU. Linux moves pages between an active and an inactive list, using the accessed bit to see which pages were used recently. Windows ages the pages of each program’s working set using the same bit, and trims the pages that have not been used for the longest time."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Page replacement** with **LRU** with the same pages and 3 frames. Press **Play** and watch each page come in, and see which page is removed when the frames are full. The counter shows the faults. The lab also shows when each page in RAM was last used."
        ]
      }
    ],
    "summary": [
      "LRU removes the page that was not used for the longest time. It is a good guess, and real systems use methods close to it."
    ]
  },
  {
    "topicId": "m09-second-chance",
    "intro": "Second Chance replacement is FIFO with one extra check. Before removing the oldest page, it looks at the page’s accessed bit. If the page was used recently, it gets a second chance: the bit is cleared and the page is moved to the back of the line.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a library that removes the oldest books to make room for new ones. Before removing a book, the librarian checks if anyone borrowed it recently. If yes, the book stays, but its “recently borrowed” sticker is removed. If nobody borrows it before the librarian comes back, it will be removed next time.",
          "Second Chance fixes the biggest problem of FIFO: removing an old page that is still used all the time."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The CPU sets the accessed bit of a page every time the page is used. When a page must be removed, the operating system looks at the oldest page. If its bit is 0, it is removed. If its bit is 1, the bit is set to 0, and the page goes to the back of the queue as if it had just arrived. Then the next oldest page is checked, and so on."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The program uses its pages in this order: 7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1. There are 3 frames, and they start empty. A “fault” means the page was not in a frame and had to be loaded.",
          "Every time a page is used, its bit becomes 1.",
          "**Page 3 must come in.** The oldest pages are 0, 1 and 2. Page 0 was just used, so its bit is 1. It gets a second chance: the bit is cleared, and it moves to the back. Page 1 has bit 0, so 1 is removed. Unlike FIFO, page 0 stays.",
          "At the end, Second Chance has 14 faults. That is better than FIFO (15), because pages that are used often stay in RAM longer."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** uses the same idea: when it scans the inactive list, a page with its accessed bit set is given a second chance and moved to the active list. **Windows** checks the same bit when it ages the pages of a working set: a page that was used gets younger again."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Page replacement** with the Clock method, which is Second Chance drawn as a circle. Press **Play** and watch pages with bit 1 be skipped and get bit 0, and the first page with bit 0 be removed."
        ]
      }
    ],
    "summary": [
      "Second Chance is FIFO that skips pages used recently. Each skipped page loses its bit, so it is removed next time if it is not used again."
    ]
  },
  {
    "topicId": "m09-clock",
    "intro": "The Clock algorithm is a fast way to do Second Chance. The pages in RAM are arranged in a circle, like the numbers on a clock. A hand points to one page. When a page must be removed, the hand moves around the circle until it finds a page that was not used recently.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a security guard walking around a building, checking each door in a circle. At each door, if the light is on (someone used it recently), the guard switches the light off and moves on. The first door with the light already off is the one the guard chooses.",
          "Clock does the same work as Second Chance, but it does not have to move pages around in a list. Only the hand moves."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each page has an accessed bit, which the CPU sets to 1 when the page is used. When a page must be removed, the hand looks at the page it points to. If the bit is 1, it is set to 0, and the hand moves to the next page. If the bit is 0, that page is removed, the new page goes into its frame, and the hand moves one step forward."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The program uses its pages in this order: 7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1. There are 3 frames, and they start empty. A “fault” means the page was not in a frame and had to be loaded.",
          "**Pages 7, 0 and 1** fill the frames, and the hand points at 7.",
          "**Page 2.** 7’s bit is 1, so it is set to 0 and the hand moves on. 0 and 1 also have bit 1, so they are set to 0. The hand comes back to 7, which now has bit 0, so 7 is removed.",
          "**Page 0.** It is in RAM, so its bit becomes 1 again.",
          "**Page 3.** The hand points at 0, which has bit 1, so it is cleared and skipped. 1 has bit 0, so 1 is removed.",
          "At the end, Clock has 14 faults, the same as Second Chance, because it is the same method."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "The Clock idea is used in many real kernels. Older **Linux** versions and the BSD systems used a clock-like scan of pages. Today, Linux scans its active and inactive lists in a similar way. **Windows** checks and clears the accessed bits of the pages in each working set when it decides which pages to trim."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Page replacement** with **Clock** with the same pages and 3 frames. Press **Play** and watch each page come in, and see which page is removed when the frames are full. The counter shows the faults. The circle shows the hand and the bit of each page."
        ]
      }
    ],
    "summary": [
      "Clock moves a hand around the pages, clears the bit of pages that were used, and removes the first page whose bit is already 0."
    ]
  },
  {
    "topicId": "m09-lfu",
    "intro": "LFU (Least Frequently Used) replacement counts how many times each page has been used. When a page must be removed, it removes the page with the smallest count. The idea is that a page used many times is important.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of the apps on your phone’s home screen. When there is no room for a new app, you remove the app you have opened the fewest times.",
          "LFU keeps pages that are used again and again, like the main loop of a program."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each page in RAM has a counter. Every time the page is used, its counter goes up by one. When a page must be removed, the page with the smallest counter is removed. If two pages have the same count, the one that came in first is removed.",
          "The problem is that a page that was used a lot long ago keeps its high count, and stays in RAM even when it is not needed any more."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The program uses its pages in this order: 7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1. There are 3 frames, and they start empty. A “fault” means the page was not in a frame and had to be loaded.",
          "**Pages 7, 0 and 1** come in, each with a count of 1.",
          "**Page 2.** All counts are 1, so the oldest page, 7, is removed.",
          "**Page 0** is used again: its count becomes 2.",
          "**Page 3.** The counts are 0: 2, 1: 1 and 2: 1. Page 1 has the smallest count and came in before page 2, so 1 is removed.",
          "At the end, LFU has 13 faults. Page 0 is used often, so its high count keeps it in RAM."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** do not use pure LFU for page replacement, because old counts make it slow to react when a program changes what it is doing. But counting uses is important in other places, like caches in databases and web servers."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Page replacement** with **LFU** with the same pages and 3 frames. Press **Play** and watch each page come in, and see which page is removed when the frames are full. The counter shows the faults. The lab also shows the count of each page."
        ]
      }
    ],
    "summary": [
      "LFU removes the page that has been used the fewest times. It keeps busy pages, but old counts can keep unneeded pages too long."
    ]
  },
  {
    "topicId": "m09-mfu",
    "intro": "MFU (Most Frequently Used) replacement removes the page with the highest use count. The idea is the opposite of LFU: a page with a small count probably came in only recently and will still be needed, while a page with a big count has probably finished its work.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a newspaper stand. The papers that many people already bought are probably old news by now. The paper that just arrived, with few sales so far, is the one people will still want.",
          "MFU is taught mainly to compare with LFU. In practice, it usually works poorly."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each page has a counter, like in LFU. When a page must be removed, the page with the biggest counter is removed. If two pages have the same count, the one that came in first is removed."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The program uses its pages in this order: 7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1. There are 3 frames, and they start empty. A “fault” means the page was not in a frame and had to be loaded.",
          "**Pages 7, 0 and 1** come in, each with a count of 1.",
          "**Page 2.** All counts are 1, so the oldest page, 7, is removed.",
          "**Page 0** is used again: its count becomes 2.",
          "**Page 3.** Page 0 has the biggest count (2), so 0 is removed, even though it was just used.",
          "At the end, MFU has 15 faults, as bad as FIFO. It keeps removing page 0, which this program uses all the time."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** do not use MFU. It is part of the textbook list to show that a method that sounds reasonable can be a bad guess for real programs."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Page replacement** with **MFU** with the same pages and 3 frames. Press **Play** and watch each page come in, and see which page is removed when the frames are full. The counter shows the faults. Compare its fault count with LFU."
        ]
      }
    ],
    "summary": [
      "MFU removes the page used most often. It is usually a bad choice, because busy pages are often still needed."
    ]
  },
  {
    "topicId": "m09-beladys-anomaly",
    "intro": "Belady’s anomaly is a strange result: with FIFO replacement, giving a program more frames can cause more page faults, not fewer. It was found by László Bélády in 1969.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "You would expect that a bigger fridge means fewer trips to the shop. With most methods, that is true. But with FIFO, a bigger fridge can sometimes mean more trips, because it throws food out only by age, and the timing can work out badly.",
          "This shows that FIFO is not a reliable method. Methods like LRU and Optimal never have this problem: more frames never give them more faults."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "With FIFO, the set of pages in RAM with 4 frames is not always a bigger version of the set with 3 frames. So a page that would still be in RAM with 3 frames can already be gone with 4 frames. LRU and Optimal are “stack algorithms”: the pages kept with 3 frames are always also kept with 4 frames, so they cannot have the anomaly."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The program uses its pages in this order: 1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5. We use FIFO.",
          "**With 3 frames.** Counting every fault gives 9 page faults.",
          "**With 4 frames.** Counting again gives 10 page faults.",
          "One more frame, and one more fault. With LRU, the same pages give 10 faults with 3 frames and 8 faults with 4 frames, as you would expect."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** do not use pure FIFO, so they do not suffer from Belady’s anomaly in this form. Their methods work almost like LRU, where more memory always helps or at least does not hurt."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Page replacement** with FIFO, these pages and 4 frames. Press **Play** and count the faults, then switch to 3 frames and play again. The 3-frame run has fewer faults."
        ]
      }
    ],
    "summary": [
      "Belady’s anomaly means that with FIFO, more frames can give more page faults. LRU and Optimal never have this problem."
    ]
  },
  {
    "topicId": "m09-working-sets",
    "intro": "The working set of a program is the set of pages it has used in the last short while. These are the pages it needs in RAM right now to run without many page faults. The “short while” is a window of the last Δ (delta) page uses.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a cook preparing a meal. The working set is what is on the counter right now: the pan, the oil, the onions, the knife. Things used yesterday, like the cake tin, can stay in the cupboard. If the counter is too small for today’s meal, the cook keeps running to the cupboard and nothing gets done.",
          "If the operating system gives each program enough frames for its working set, programs run smoothly. If the working sets of all programs together do not fit in RAM, the computer becomes very slow."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The working set is measured by looking at the last Δ pages the program used. Every different page in that window is in the working set. If Δ is too small, the working set misses pages the program still needs. If Δ is too big, it includes old pages that are not needed any more.",
          "The operating system adds up the working sets of all programs. If the total is bigger than RAM, it stops one program for a while, so the others have enough room."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "Working set = the different pages used in the last Δ uses",
            "meaning": "Example: Δ = 5, last uses 2, 1, 3, 2, 1. Working set = {1, 2, 3}."
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The window is Δ = 5. The program uses its pages in this order: 1, 2, 1, 3, 2, 1, 2, 7, 7, 8, 7, 8.",
          "**After the 6th use.** The last 5 uses are 2, 1, 3, 2, 1. The different pages are 1, 2 and 3. So the working set is {1, 2, 3}, size 3.",
          "**After the 12th use.** The last 5 uses are 7, 7, 8, 7, 8. The working set is {7, 8}, size 2.",
          "The program moved from one part of its work to another, and its working set changed and got smaller."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Windows** keeps a working set for every program, with a minimum and a maximum size. When memory is low, it trims the pages that have not been used recently. Task Manager shows each program’s working set as its memory use. **Linux** does not keep a working set per program, but it uses the same idea to detect when pages are thrown out and then needed again soon (refaults)."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Working set (window Δ)**. You see the pages the program uses over time, and a window of Δ uses slides along. The working set is drawn under it, and you can change Δ to see the working set grow or shrink."
        ]
      }
    ],
    "summary": [
      "The working set is the pages a program used in its last Δ uses. If all working sets fit in RAM, programs run smoothly."
    ]
  },
  {
    "topicId": "m09-locality",
    "intro": "Locality of reference means that a program usually uses the same small group of pages for a while, and then moves to another small group. Programs do not jump randomly all over their memory.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of reading a book. You read page after page in the same chapter for an hour. You do not jump from page 5 to page 300 and then to page 12. And you often look back at the page you just read.",
          "Locality is the reason virtual memory and caches work at all. Because programs use only a few pages at a time, keeping those few pages in RAM is enough."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "There are two kinds of locality. Time locality: a page used just now will probably be used again soon, like the code of a loop. Space locality: when a program uses an address, it will probably use the addresses right next to it soon, like going through a list one element after another.",
          "A group of pages that a program uses together for a while is called a locality. When the program moves to another task, it moves to a new locality."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A program runs in two steps. First, it fills a list of 1,000 numbers, and then it adds them up.",
          "**Filling the list.** The list is in pages 10 to 13. The loop code is in page 2. For a long time, the program uses only pages 2, 10, 11, 12 and 13. That is its first locality.",
          "**Adding up.** Now the code for adding is in page 3, and it reads the list again, so the program uses pages 3, 10, 11, 12 and 13. That is its second locality.",
          "Out of perhaps 100 pages, the program needs only 5 at any one time."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** both depend on locality. They read some pages ahead when a program goes through a file in order (space locality), and they keep recently used pages in RAM (time locality). In Linux, perf can record which addresses a program uses, to see its locality."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Locality of reference**. The chart shows which page the program uses at each moment. You can see bands where the program stays in the same few pages, and jumps when it moves to a new locality."
        ]
      }
    ],
    "summary": [
      "Programs use a small group of pages for a while, then move to another group. This locality is why keeping a few pages in RAM is enough."
    ]
  },
  {
    "topicId": "m09-thrashing",
    "intro": "Thrashing happens when programs do not have enough frames for the pages they are using. They cause page faults all the time, the disk is always busy, and the CPU waits. The computer is busy moving pages instead of doing real work.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a small desk with too many open books. Every time you need a book, you must put another one back on the shelf. A minute later, you need the one you just put back. You spend all your time swapping books and never get to read.",
          "When a computer thrashes, everything becomes extremely slow, and the mouse and keyboard may stop reacting."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When more programs run, each one gets fewer frames. At first this is fine, and the CPU is busier. But at some point, the working sets of all the programs no longer fit in RAM. Each program then faults often and waits for the disk. The CPU has nothing to do, so the system may even start more programs, which makes it worse.",
          "The fix is to run fewer programs at the same time, or to give programs enough frames for their working sets, or to add more RAM."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "RAM has 12 frames. Each program needs about 4 frames for its working set.",
          "**2 programs.** They need 8 frames. Both fit, and the CPU is busy most of the time.",
          "**3 programs.** They need 12 frames. It just fits, and the CPU is very busy.",
          "**4 programs.** They need 16 frames, but there are only 12. Each program keeps losing pages it still needs. Page faults happen all the time, the queue at the disk grows, and the CPU is idle most of the time. This is thrashing.",
          "Adding one more program made the computer much slower, not faster."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** watches for thrashing with “refaults” (pages that come back soon after they were removed) and with pressure information in /proc/pressure/memory. If memory runs out completely, it stops a program with the OOM killer. **Windows** trims working sets when memory is low, and you can see high “hard faults/sec” in Resource Monitor when it thrashes."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Thrashing & frame allocation** with 8 programs. Press **Play** and watch the CPU, the disk queue and the faults. The chart shows CPU use as more programs are added: it rises, and then it falls when thrashing starts."
        ]
      }
    ],
    "summary": [
      "Thrashing means the programs do not have enough frames, so they fault all the time and the CPU waits for the disk."
    ]
  },
  {
    "topicId": "m09-pff",
    "intro": "Page Fault Frequency (PFF) is a way to give each program the right number of frames by watching how often it causes page faults. If a program faults too often, it gets more frames. If it almost never faults, it gives some frames back.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a thermostat in a room. If the room is too cold, it turns the heating up. If it is too hot, it turns it down. It does not need to know why the room is cold. It just reacts to the temperature.",
          "PFF works the same way, with page faults instead of temperature. It is simpler than measuring the working set, and it reacts to what really happens."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The operating system sets two limits: a lower limit and an upper limit. Every few page uses, it measures each program’s fault rate (faults divided by uses). If the rate is above the upper limit, the program gets one more frame. If the rate is below the lower limit, the program gives one frame back. If no free frames are left for a program that needs more, a program may be stopped for a while."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "Fault rate = faults ÷ page uses in the window",
            "meaning": "Example: 4 faults in 8 uses. 4 ÷ 8 = 0.5, above the upper limit, so add a frame."
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The lower limit is 0.1 and the upper limit is 0.3. The rate is measured every 8 page uses.",
          "**First window.** The program had 4 faults in 8 uses: 4 ÷ 8 = 0.5. That is above 0.3, so it gets one more frame.",
          "**Next window.** It had 2 faults in 8 uses: 2 ÷ 8 = 0.25. That is between the limits, so nothing changes.",
          "**Later.** It had 0 faults in 8 uses: 0 ÷ 8 = 0. That is below 0.1, so it gives one frame back to other programs."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Windows** works in a similar way: it lets a program’s working set grow while it faults and memory is free, and trims it when memory is low. **Linux** does not use PFF for each program. It removes pages from the whole system, but it watches refaults, which is a similar signal."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Page-fault frequency**. Press **Play** and watch the fault rate of each window. When it goes above the upper line, the program gets a frame, and when it goes below the lower line, it gives one back."
        ]
      }
    ],
    "summary": [
      "PFF gives a program more frames when it faults too often and takes frames away when it faults very rarely."
    ]
  },
  {
    "topicId": "m09-frame-allocation",
    "intro": "Frame allocation decides how many frames of RAM each program gets. The two simple methods are equal allocation, where every program gets the same number, and proportional allocation, where bigger programs get more.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of sharing pizza at a party. You can give everyone the same number of slices. Or you can give more slices to people who are hungrier. Giving a small child as many slices as a big adult wastes pizza, but giving a big adult too few leaves them hungry.",
          "If a program gets too few frames, it faults all the time. If it gets too many, other programs do not have enough."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "**Equal allocation.** If there are m frames and n programs, each program gets m ÷ n frames.",
          "**Proportional allocation.** Each program gets frames in proportion to its size. A program of size s gets s ÷ S × m frames, where S is the size of all programs together.",
          "Every program also needs a minimum number of frames, so that one instruction can always finish. Some programs can also be given more frames because they are more important."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "Frames for a program = its size ÷ total size × frames",
            "meaning": "Example: 127 ÷ 137 × 62 = about 57 frames."
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "There are 62 free frames and two programs. P1 has 10 pages and P2 has 127 pages.",
          "**Equal allocation.** Each gets 62 ÷ 2 = 31 frames. P1 needs only 10, so 21 frames are wasted, while P2, which is much bigger, gets only 31.",
          "**Proportional allocation.** The total size is 10 + 127 = 137. P1 gets 10 ÷ 137 × 62 = about 4 frames. P2 gets 127 ÷ 137 × 62 = about 57 frames.",
          "Proportional allocation gives the big program what it needs and does not waste frames on the small one."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Windows** gives each program a working set with a minimum and maximum size, and changes it while the program runs. **Linux** does not give each program a fixed number of frames. It shares RAM between all programs, but you can limit the memory of a group of programs with cgroups (used by Docker and systemd)."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Thrashing & frame allocation** with proportional allocation. Press **Play** and see how many frames each program gets and how many faults it has. You can switch to equal allocation and compare."
        ]
      }
    ],
    "summary": [
      "Frame allocation decides how many frames each program gets: the same for all, or more for bigger programs."
    ]
  },
  {
    "topicId": "m09-global-replacement",
    "intro": "Global replacement means that when a program needs a frame, the operating system can take a frame from any program, not only from the program itself. All programs compete for all of RAM.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of one shared fridge in a house. When you need space, you can take out anyone’s food, not only your own. The space goes to whoever needs it most right now. But someone may come home and find their food gone.",
          "Global replacement uses RAM well, because frames move to the programs that need them. But one program can take frames from others and make them slow."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When a page fault happens and there is no free frame, the operating system looks at all pages of all programs and removes the best victim, for example the least recently used page in the whole computer. The number of frames each program has changes all the time."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "RAM has 12 frames, and 4 programs are running. One program starts working on a big task.",
          "**The big task.** It causes many page faults. Each time, the least recently used page in the whole computer is removed, and often it belongs to another program.",
          "**The result.** The busy program grows to 6 frames, and the others shrink. When the others need their pages again, they fault, and take frames back.",
          "RAM is used where it is needed most, but a program’s speed depends on what the other programs are doing."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** uses global replacement: kswapd removes pages from the whole system (per memory area and per cgroup), not from one program. **Windows** mostly uses local replacement: each program has its own working set, and pages are trimmed from that working set."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Thrashing & frame allocation** with **Global LRU**. Press **Play** and watch the frames of each program change as they take frames from each other. Add programs and watch the CPU use rise and then fall."
        ]
      }
    ],
    "summary": [
      "Global replacement lets a program take frames from any program. RAM is used well, but programs can slow each other down."
    ]
  },
  {
    "topicId": "m09-local-replacement",
    "intro": "Local replacement means that when a program needs a frame, it must remove one of its own pages. Each program keeps its own set of frames, and other programs cannot take them.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a shared fridge where everyone has their own shelf. When your shelf is full, you must take out some of your own food. Nobody else can touch your shelf, and you cannot touch theirs.",
          "Local replacement keeps programs from slowing each other down. But a program may have empty space on its shelf while another program is short of space."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each program gets a number of frames, for example by equal or proportional allocation. When it faults and all its frames are used, the victim is chosen only from its own pages. The program’s number of frames stays the same, unless the operating system changes it on purpose."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "RAM has 12 frames, and 3 programs get 4 frames each (equal allocation). Program P1 needs 6 frames for its working set, and P2 needs only 2.",
          "**P1.** It has only 4 frames, but needs 6. It keeps removing its own pages that it still needs, so it faults a lot.",
          "**P2.** It uses only 2 of its 4 frames. The other 2 are not useful to it, but P1 cannot take them.",
          "P1 is slow and P2 wastes frames. But P1’s faults do not make P2 or P3 any slower."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Windows** mostly uses local replacement: each program has its own working set, and when it is full, the program’s own oldest pages are trimmed. Windows also changes the working set sizes over time, so programs that need more can grow when memory is free. **Linux** mostly uses global replacement, but memory limits in cgroups work in a local way for each group."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Thrashing & frame allocation** with equal local allocation. Press **Play** and watch each program replace only its own pages, while its number of frames stays the same."
        ]
      }
    ],
    "summary": [
      "Local replacement lets a program remove only its own pages. Programs do not slow each other down, but frames can be wasted."
    ]
  },
  {
    "topicId": "m09-prepaging",
    "intro": "Prepaging means loading some pages into RAM before the program asks for them. When a program needs one page, the operating system also reads the pages that it will probably need next. This avoids many page faults.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of reading a series of books. When you go to the library for book 1, you take books 2 and 3 as well, because you will surely want them soon. This saves you two trips.",
          "Reading many pages from the disk at once is much faster than reading them one by one, because each request to the disk has a fixed waiting time."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When a page fault happens, the operating system reads not only that page but also some pages next to it. If the program really uses them, it saves faults and time. If it does not use them, the time and the RAM for those pages were wasted. So prepaging works best when a program goes through its data in order, like reading a file from start to end."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A program reads a file of 32 pages from start to end.",
          "**Demand paging (no prepaging).** Every page causes a fault and a separate request to the disk: 32 faults and 32 requests. In the lab, this takes 288 time units.",
          "**Linux readahead.** The first fault reads 4 pages. When the program reaches a marked page, Linux starts reading the next group, twice as big, in the background. In the end, there is only 1 fault and 4 requests, and it takes 98 time units.",
          "**Windows clustering.** Each fault reads a group of 8 pages around the needed page. There are 4 faults and 4 requests, and it takes 120 time units.",
          "Reading ahead made the same work about 3 times faster."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** reads ahead for files and swap, and the group size grows when a program keeps reading in order. You can see the setting with blockdev --getra. **Windows** reads pages in clusters on page faults, and its prefetcher (the SysMain service) remembers which pages a program used last time it started, and loads them early the next time."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens **Prepaging (readahead)**. Press **Play** to watch the program read the file, and switch between demand paging, Linux readahead and Windows clustering to compare their faults and time."
        ]
      }
    ],
    "summary": [
      "Prepaging loads pages before they are asked for. When a program reads data in order, it saves many page faults."
    ]
  },
]);
