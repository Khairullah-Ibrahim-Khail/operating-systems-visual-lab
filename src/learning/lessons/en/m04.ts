import { collect, lesson } from './build';
import type { Lesson } from '../lesson.types';

/** Module 4 — CPU scheduling. Simple English; every topic says what its lab shows. */
export const m04 = collect(<Lesson[]>[
  {
    topicId: 'm04-fundamentals',
    intro: 'Think about your laptop. You open a browser, play music and chat with a friend, all at the same time. But the CPU, the part that runs programs, can run only **one program at a time** on each core. So how do all these programs run together? The operating system gives each program the CPU for a short time, then the next one, very fast. Deciding which program gets the CPU next is called **CPU scheduling**.',
    blocks: [
      {
        kind: 'text',
        heading: 'topic.sections.why',
        paragraphs: [
          'Most programs do not use the CPU all the time. They often stop and wait. They wait for a file, for the internet, or for you to type. If the CPU also waited, it would do nothing.',
          'So when one program waits, the operating system gives the CPU to another program. The CPU never stands still, and you feel that all programs run at the same time.',
        ],
      },
      {
        kind: 'text',
        heading: 'topic.sections.how',
        paragraphs: [
          'Think of people waiting in a line at a shop. Programs that are ready to run also wait in a line. This line is called the **ready queue**. The **scheduler** chooses which program goes next. Then the **dispatcher** gives the CPU to that program, and the program continues from the place where it stopped before.',
          'The program runs until it finishes, until it has to wait for something, or until its time is over. A small timer in the CPU tells the operating system when the time is over. Then the next program gets the CPU. This happens hundreds of times every second, so you do not notice it.',
        ],
      },
      {
        kind: 'callout',
        tone: 'note',
        title: 'In real systems',
        paragraphs: ['**Linux** tries to be fair: it gives every program the same amount of CPU time. **Windows** uses priorities: every program has a number from 0 to 31, and the program with the bigger number runs first.'],
      },
      {
        kind: 'callout',
        tone: 'example',
        title: 'In the lab',
        paragraphs: ['Open the simulation and press **Play**. You will see programs wait in the line, run on the CPU, and leave the CPU when they have to wait for the disk.'],
      },
    ],
    summary: ['The CPU runs one program at a time. The scheduler chooses the next program, and the dispatcher gives it the CPU.'],
  },
  {
    topicId: 'm04-criteria',
    intro: 'There are many ways to choose the next program. How do we know which way is better? We measure. These measurements are called **scheduling criteria**. They are like the marks a teacher gives to a student, but here we give them to a scheduler.',
    blocks: [
      {
        kind: 'text',
        heading: 'topic.sections.why',
        paragraphs: [
          'Think of two shops with the same number of customers. In the first shop, people are served fast. In the second shop, some people wait a very long time. Both shops sell the same things, but the first shop is better. Schedulers are the same. We need numbers to see which scheduler is better.',
        ],
      },
      {
        kind: 'text',
        heading: 'topic.sections.how',
        paragraphs: [
          'Two measurements look at the whole computer. **CPU utilization** shows how much of the time the CPU is working. **Throughput** shows how many programs finish in a fixed time, for example in one second. For these two, a bigger number is better.',
          'Three measurements look at each program, like each customer in the shop. **Turnaround time** is the time from when the program arrives until it finishes. **Waiting time** is the time the program spends in the line, doing nothing. **Response time** is the time until the program gets the CPU for the first time. For these three, a smaller number is better.',
          'You cannot make all five numbers perfect together. For example, if every program gets only a very short time on the CPU, programs answer fast. But the CPU then loses a lot of time switching from one program to another. A good scheduler keeps all the numbers reasonable.',
        ],
      },
      {
        kind: 'callout',
        tone: 'note',
        title: 'In real systems',
        paragraphs: ['On a phone or a laptop, **response time** matters most, so the screen reacts quickly when you touch or click. On big servers that run long jobs, **throughput** matters more, so they finish more work. **Linux** and **Windows** both try to make your computer react quickly.'],
      },
      {
        kind: 'callout',
        tone: 'example',
        title: 'In the lab',
        paragraphs: ['Open the simulation and click **Metrics**. Choose one measurement at the top and press **Play**. You will see the measurement on the timeline, and the table shows the average of all programs.'],
      },
    ],
    summary: ['We use five measurements to compare schedulers. The CPU should work a lot, many programs should finish, and programs should not wait long.'],
  },
  {
    topicId: 'm04-cpu-utilization',
    intro: 'CPU utilization shows how much of the time the CPU is working. If the CPU works for 9 seconds out of 10 seconds, the CPU utilization is 90%. In the other 1 second the CPU did nothing. When the CPU does nothing, we say it is **idle**.',
    blocks: [
      {
        kind: 'text',
        heading: 'topic.sections.why',
        paragraphs: [
          'The CPU is the most important part of the computer. When it is idle, its power is wasted. So we want the CPU to work as much as possible. But it should not be so full of work that your programs become slow.',
        ],
      },
      {
        kind: 'formula',
        formulas: [{ expr: 'CPU utilization = working time ÷ total time', meaning: 'Example: the CPU works for 18 ms out of 20 ms. 18 ÷ 20 = 0.9, which is 90%.' }],
      },
      {
        kind: 'text',
        heading: 'topic.sections.how',
        paragraphs: [
          'The CPU becomes idle when all programs are waiting at the same time, for example when all of them wait for the disk. No program is ready, so the CPU has nothing to run.',
          'Some programs need the CPU almost all the time. For example, a video converter works without a break until the video is ready.',
          'Other programs need the CPU only for a moment, and then they wait. For example, a text editor works for a moment when you press a key, and then it waits for your next key.',
          'If the computer runs only text editors, the CPU is often idle, because all of them are waiting for you. But if a text editor and a video converter run together, the video converter can use the CPU while the editor waits for your typing. Then the CPU is almost never idle.',
        ],
      },
      {
        kind: 'callout',
        tone: 'note',
        title: 'In real systems',
        paragraphs: ['On **Windows**, open Task Manager and look at the Performance tab to see the CPU percentage. On **Linux**, type `top` in a terminal. It is normal if the number is low most of the time. A laptop is often idle, and this saves battery.'],
      },
      {
        kind: 'callout',
        tone: 'example',
        title: 'In the lab',
        paragraphs: ['Click **Metrics**, choose **CPU utilization** and press **Play**. The top row shows the CPU. Red stripes show the times when the CPU was idle. The percentage changes while time goes on.'],
      },
    ],
    summary: ['CPU utilization is the part of the time the CPU is working. Running different kinds of programs together keeps the CPU from being idle.'],
  },
  {
    topicId: 'm04-throughput',
    intro: 'Throughput shows how many programs finish in a fixed time. For example, if 6 programs finish in 1 minute, the throughput is 6 programs per minute. A bigger number means the computer gets more work done.',
    blocks: [
      {
        kind: 'text',
        heading: 'topic.sections.why',
        paragraphs: [
          'Think of a bakery. One baker makes 20 cakes in an hour. Another baker makes 30 cakes in an hour. The second baker has a higher throughput. For a computer, we count finished programs instead of cakes. Big servers, which run many jobs for many people, care a lot about this number.',
        ],
      },
      {
        kind: 'formula',
        formulas: [{ expr: 'Throughput = number of finished programs ÷ time', meaning: 'Example: 3 programs finish in 30 ms. 3 ÷ 30 = 0.1, so 0.1 programs finish every millisecond (1 program every 10 ms).' }],
      },
      {
        kind: 'text',
        heading: 'topic.sections.how',
        paragraphs: [
          'The order of the programs matters. If the short programs run first, many programs are already finished after a short time. If one very long program runs first, the short programs must wait behind it, and for a long time no program finishes.',
          'Switching also matters. Every time the CPU moves from one program to another, it needs a little time to save the first program and load the next one. In that time no program does any work. If the CPU switches too often, fewer programs finish.',
        ],
      },
      {
        kind: 'callout',
        tone: 'note',
        title: 'In real systems',
        paragraphs: ['Servers that do a lot of work, for example a web server, try to finish as many requests as possible every second. **Linux** lets these servers use longer CPU times for each program, so the CPU switches less and more work gets done.'],
      },
      {
        kind: 'callout',
        tone: 'example',
        title: 'In the lab',
        paragraphs: ['Click **Metrics**, choose **Throughput** and press **Play**. Every time a program finishes, a line and a number appear on the timeline. The box on the right shows how many programs finished, and the throughput.'],
      },
    ],
    summary: ['Throughput is the number of programs that finish in a fixed time. Running short programs first and switching less helps more programs finish.'],
  },
  {
    topicId: 'm04-turnaround-time',
    intro: 'Turnaround time is the total time a program spends in the computer, from the moment it arrives until the moment it finishes. For example, if a program arrives at second 2 and finishes at second 10, its turnaround time is 10 − 2 = 8 seconds.',
    blocks: [
      {
        kind: 'text',
        heading: 'topic.sections.why',
        paragraphs: [
          'Think of a laundry shop. You bring your clothes at 9 o’clock and you get them back at 12 o’clock. For you, the job took 3 hours. You do not care how much of that time the machine was washing and how much time your clothes waited in a basket. You only care about the total time. Turnaround time is this total time for a program.',
        ],
      },
      {
        kind: 'formula',
        formulas: [{ expr: 'Turnaround time = finish time − arrival time', meaning: 'Example: a program arrives at 2 and finishes at 10. 10 − 2 = 8.' }],
      },
      {
        kind: 'text',
        heading: 'topic.sections.how',
        paragraphs: [
          'Turnaround time has three parts: the time the program runs on the CPU, the time it waits in the line for the CPU, and the time it waits for the disk or other devices. The scheduler can change only the waiting in the line.',
        ],
      },
      {
        kind: 'text',
        heading: 'topic.sections.example',
        paragraphs: [
          'Three programs arrive at second 0. Program A needs 24 seconds on the CPU, program B needs 3 seconds and program C needs 3 seconds.',
          '**First order: A, then B, then C.** A finishes at second 24. B runs next and finishes at 24 + 3 = 27. C finishes at 27 + 3 = 30. They all arrived at 0, so their turnaround times are 24, 27 and 30. The average is (24 + 27 + 30) ÷ 3 = 27 seconds.',
          '**Second order: B, then C, then A.** B finishes at second 3. C finishes at 3 + 3 = 6. A finishes at 6 + 24 = 30. Their turnaround times are 3, 6 and 30. The average is (3 + 6 + 30) ÷ 3 = 13 seconds.',
          'The programs are the same. Only the order changed, and the average turnaround time went down from 27 seconds to 13 seconds, because the short programs ran first.',
        ],
      },
      {
        kind: 'callout',
        tone: 'note',
        title: 'In real systems',
        paragraphs: ['When you copy a big file or export a video, the time you wait from clicking the button until the job is done is its turnaround time. **Linux** and **Windows** do not know in advance how long a program will need, so they cannot always run the short programs first. They share the CPU between programs instead.'],
      },
      {
        kind: 'callout',
        tone: 'example',
        title: 'In the lab',
        paragraphs: ['Click **Metrics**, choose **Turnaround time** and press **Play**. For every program, a bracket goes from its arrival (▼) to its finish (●), and the subtraction is written under it.'],
      },
    ],
    summary: ['Turnaround time is finish time minus arrival time. Running short programs first makes the average turnaround time smaller.'],
  },
  {
    topicId: 'm04-waiting-time',
    intro: 'Waiting time is the time a program spends ready to run, but not running, because the CPU is busy with another program. For example, if a program is ready at second 0 and gets the CPU only at second 5, it has waited 5 seconds.',
    blocks: [
      {
        kind: 'text',
        heading: 'topic.sections.why',
        paragraphs: [
          'Think of a doctor’s office. You arrive and sit in the waiting room. The doctor is busy with other patients, so you just sit there. That sitting time is your waiting time. Nothing useful happens to you while you sit there. It is simply lost time.',
          'Waiting time is the one part that the scheduler can really change. A program always needs the same time on the CPU, and the disk always needs the same time to read. But the order in which the scheduler picks programs decides how long each one sits in the line. This is why we use waiting time to compare scheduling methods.',
        ],
      },
      {
        kind: 'formula',
        formulas: [
          { expr: 'Waiting time = turnaround time − burst time', meaning: 'Burst time is the time the program needs on the CPU. Example: turnaround 8, burst 3. 8 − 3 = 5.' },
        ],
      },
      {
        kind: 'text',
        heading: 'topic.sections.how',
        paragraphs: [
          'A program can be in three situations: it runs on the CPU, it waits for the disk or another device, or it is ready and waits in the line for the CPU. Only the last one counts as waiting time. If a program also used the disk, we subtract that time too: waiting time = turnaround time − burst time − disk time.',
        ],
      },
      {
        kind: 'text',
        heading: 'topic.sections.example',
        paragraphs: [
          'Three programs arrive at second 0. Program A needs 24 seconds on the CPU, program B needs 3 seconds and program C needs 3 seconds.',
          '**First order: A, then B, then C.** A starts at once, so A waits 0 seconds. B must wait until A finishes, so B waits 24 seconds. C must wait for A and B, so C waits 24 + 3 = 27 seconds. The average waiting time is (0 + 24 + 27) ÷ 3 = 17 seconds.',
          '**Second order: B, then C, then A.** B starts at once, so B waits 0 seconds. C waits for B, so C waits 3 seconds. A waits for B and C, so A waits 3 + 3 = 6 seconds. The average waiting time is (0 + 3 + 6) ÷ 3 = 3 seconds.',
          'The programs are the same. Only the order changed, and the average waiting time went down from 17 seconds to 3 seconds.',
        ],
      },
      {
        kind: 'callout',
        tone: 'note',
        title: 'In real systems',
        paragraphs: ['When your computer feels slow because many programs are open, part of that is waiting time: programs are ready, but they must take turns on the CPU. **Linux** keeps a count of how long each program waited in its ready line. **Windows** calls these programs “Ready” threads, which means they are waiting for a CPU core.'],
      },
      {
        kind: 'callout',
        tone: 'example',
        title: 'In the lab',
        paragraphs: ['Click **Metrics**, choose **Waiting time** and press **Play**. The amber parts of each row are the times the program was ready but not running. When a program finishes, the lab adds up its amber parts and shows the total.'],
      },
    ],
    summary: ['Waiting time is the time a program sits ready in the line for the CPU. The order the scheduler chooses decides how big it is.'],
  },
  {
    topicId: 'm04-response-time',
    intro: 'Response time is how long a program waits from the moment it arrives until it gets the CPU for the first time. It does not wait for the program to finish. It only measures how fast the program gets its first turn. For example, if a program arrives at second 2 and first runs at second 5, its response time is 5 − 2 = 3 seconds.',
    blocks: [
      {
        kind: 'text',
        heading: 'topic.sections.why',
        paragraphs: [
          'Think of a restaurant. You sit down at a table. Even if the food takes 30 minutes, you are happy when a waiter comes in the first minute and takes your order. But if nobody comes to your table for 20 minutes, you feel ignored. Response time is that first minute.',
          'Computers are the same. When you press a key, you want to see the letter on the screen right away. You do not care if a big video export in the background finishes one second later. Programs that you use with the keyboard and the mouse need a short response time, or the computer feels slow and frozen.',
        ],
      },
      {
        kind: 'formula',
        formulas: [{ expr: 'Response time = first run time − arrival time', meaning: 'Example: a program arrives at 2 and first gets the CPU at 5. 5 − 2 = 3.' }],
      },
      {
        kind: 'text',
        heading: 'topic.sections.how',
        paragraphs: [
          'Response time and waiting time are not the same. Waiting time adds up every time the program sits in the line, from its arrival until it finishes. Response time only counts the first wait, from arrival until the first turn on the CPU. After that first turn, the clock for response time stops.',
          'To make response time short, the scheduler gives each program a short turn and then lets the next one run. This way, every program starts soon, even when one of them is very long.',
        ],
      },
      {
        kind: 'text',
        heading: 'topic.sections.example',
        paragraphs: [
          'Three programs arrive at second 0. Program A needs 24 seconds on the CPU, program B needs 3 seconds and program C needs 3 seconds.',
          '**First way: each program runs until it finishes (A, then B, then C).** A starts at second 0, so its response time is 0. B starts only when A finishes, at second 24, so its response time is 24. C starts at second 27, so its response time is 27. The average response time is (0 + 24 + 27) ÷ 3 = 17 seconds.',
          '**Second way: each program gets a turn of 2 seconds, then goes to the back of the line.** A runs from 0 to 2, B runs from 2 to 4 and C runs from 4 to 6. So the response times are 0, 2 and 4. The average response time is (0 + 2 + 4) ÷ 3 = 2 seconds.',
          'With short turns, the average response time went down from 17 seconds to 2 seconds. Program A still finishes at second 30 in both ways, but B and C did not have to sit and wait for 24 seconds before they could start.',
        ],
      },
      {
        kind: 'callout',
        tone: 'note',
        title: 'In real systems',
        paragraphs: ['**Linux** gives programs short turns. When a program wakes up, for example after you press a key, Linux lets it run soon. **Windows** gives a small extra priority to a program when it receives your keyboard or mouse input, and to the window you are using, so it reacts quickly.'],
      },
      {
        kind: 'callout',
        tone: 'example',
        title: 'In the lab',
        paragraphs: ['Click **Metrics**, choose **Response time** and press **Play**. For every program, a bracket goes from its arrival (▼) to the line (│) where it runs for the first time, and the subtraction is written under it. Try **FCFS** and then **Round Robin** and compare the average.'],
      },
    ],
    summary: ['Response time is how long a program waits for its first turn on the CPU. Short turns for every program make it small.'],
  },
  {
    topicId: 'm04-arrival-time',
    intro: 'Arrival time is the moment a program comes to the scheduler and is ready to use the CPU. For example, if you open a program at second 2, its arrival time is 2. Before that moment, the scheduler cannot give it the CPU, because it is not there yet.',
    blocks: [
      {
        kind: 'text',
        heading: 'topic.sections.why',
        paragraphs: [
          'Think of a bus stop. The bus can only take the people who are already standing at the stop. A person who comes one minute after the bus leaves must wait for the next bus. The scheduler works the same way. It can only choose between programs that have already arrived.',
          'Arrival time is also the starting point for the other times. Turnaround time, waiting time and response time are all counted from the arrival time.',
        ],
      },
      {
        kind: 'text',
        heading: 'topic.sections.how',
        paragraphs: [
          'Arrival time is not something the scheduler calculates. It is given to the scheduler. A program arrives when it is started, or when it was waiting for something, like a file from the disk or a key press, and that thing is now ready.',
          'If the CPU becomes free and no program has arrived yet, the CPU has nothing to do. It stays idle (empty) until the next program arrives.',
        ],
      },
      {
        kind: 'text',
        heading: 'topic.sections.example',
        paragraphs: [
          'Program A arrives at second 0 and needs 3 seconds. Program B arrives at second 5 and needs 2 seconds.',
          'A starts at second 0 and finishes at second 3. Now the CPU is free, but B has not arrived yet. So the CPU is idle from second 3 to second 5. B arrives at second 5, starts right away and finishes at second 7.',
          'B could not start at second 3, even though the CPU was free, because B was not there yet.',
        ],
      },
      {
        kind: 'callout',
        tone: 'note',
        title: 'In real systems',
        paragraphs: ['In **Linux**, a program arrives when it is created, or when it wakes up after waiting, and Linux puts it in the ready line of a CPU core. In **Windows**, a thread arrives when it is created or when the thing it waited for is done, and Windows marks it as “Ready”.'],
      },
      {
        kind: 'callout',
        tone: 'example',
        title: 'In the lab',
        paragraphs: ['Click **Metrics**, choose **Arrival time** and press **Play**. Each ▼ shows when a program arrives. No program starts before its ▼.'],
      },
    ],
    summary: ['Arrival time is when a program becomes ready to run. The scheduler can only choose between programs that have already arrived.'],
  },
  {
    topicId: 'm04-burst-time',
    intro: 'Burst time is how much time a program needs on the CPU in one go, before it finishes or has to wait for something like the disk. For example, if a program needs the CPU for 4 seconds and then saves a file, its burst time is 4 seconds.',
    blocks: [
      {
        kind: 'text',
        heading: 'topic.sections.why',
        paragraphs: [
          'Think of a line at a shop. One customer buys one bottle of water. Another customer has a full cart. The time each customer needs at the cash desk is like burst time. If the shop knows these times, it can serve the customer with one bottle first, so they do not wait behind the full cart.',
          'Some scheduling methods, like Shortest Job First, need the burst time to decide which program goes first.',
        ],
      },
      {
        kind: 'text',
        heading: 'topic.sections.how',
        paragraphs: [
          'Most programs do not use the CPU all the time. They use the CPU for a while, then wait for the disk or the network, then use the CPU again. Each time the program uses the CPU is one CPU burst.',
          'The problem is that the computer does not know the next burst before it happens. So it guesses. A simple way to guess is to look at the past: if the program used the CPU for a short time last time, it will probably use it for a short time again.',
        ],
      },
      {
        kind: 'formula',
        formulas: [{ expr: 'Next guess = (last real burst + last guess) ÷ 2', meaning: 'Half of the new guess comes from what really happened last time, and half comes from the old guess.' }],
      },
      {
        kind: 'text',
        heading: 'topic.sections.example',
        paragraphs: [
          '**Steps of one program.** A photo program reads a photo from the disk (it waits), then works on the photo for 4 seconds (CPU burst of 4), then saves the photo to the disk (it waits again).',
          '**Guessing the next burst.** The last guess was 10 seconds, but the program really used 6 seconds. The next guess is (6 + 10) ÷ 2 = 8 seconds. Next time, the program really uses 4 seconds. The new guess is (4 + 8) ÷ 2 = 6 seconds. The guess moves closer to what the program really does.',
        ],
      },
      {
        kind: 'callout',
        tone: 'note',
        title: 'In real systems',
        paragraphs: ['**Linux** and **Windows** do not try to guess burst times. They give each program a short turn on the CPU and keep a record of how much CPU time it has used. Programs that wait a lot, like a text editor, use only short bursts, so they get the CPU quickly when they need it.'],
      },
      {
        kind: 'callout',
        tone: 'example',
        title: 'In the lab',
        paragraphs: ['Click **Metrics**, choose **Burst time** and press **Play**. The solid bars on each row are the times the program is on the CPU. When it finishes, the lab shows the total.'],
      },
    ],
    summary: ['Burst time is how long a program needs the CPU in one go. The computer does not know it in advance, so it can only guess.'],
  },
  {
    topicId: 'm04-completion-time',
    intro: 'Completion time is the moment a program finishes all its work. For example, if a program finishes at second 9, its completion time is 9. It is a point on the clock, not a length of time.',
    blocks: [
      {
        kind: 'text',
        heading: 'topic.sections.why',
        paragraphs: [
          'Think of baking a cake. You put the cake in the oven at 3 o’clock, and it is ready at 4 o’clock. The completion time is 4 o’clock. Because you also know when you started, you can say that the whole job took 1 hour.',
          'This is why we need completion time. On its own it is only a moment on the clock, but together with arrival time it tells us the turnaround time.',
        ],
      },
      {
        kind: 'formula',
        formulas: [{ expr: 'Turnaround time = completion time − arrival time', meaning: 'Example: completion at 9, arrival at 2. 9 − 2 = 7.' }],
      },
      {
        kind: 'text',
        heading: 'topic.sections.how',
        paragraphs: [
          'A program finishes when it has done its last CPU burst and tells the operating system that it is done. The completion time depends on the order the scheduler chose, because a program that waited longer in the line also finishes later.',
        ],
      },
      {
        kind: 'text',
        heading: 'topic.sections.example',
        paragraphs: [
          'Three programs run one after another. A arrives at 0 and needs 3 seconds. B arrives at 2 and needs 6 seconds. C arrives at 4 and needs 4 seconds.',
          'A runs from 0 to 3, so A’s completion time is 3. B runs next, from 3 to 9, so B’s completion time is 9. C runs from 9 to 13, so C’s completion time is 13.',
          'Now we can find each turnaround time: A is 3 − 0 = 3, B is 9 − 2 = 7 and C is 13 − 4 = 9.',
        ],
      },
      {
        kind: 'callout',
        tone: 'note',
        title: 'In real systems',
        paragraphs: ['In **Linux**, a program finishes by calling exit(). Linux frees its memory and tells the parent program that started it. In **Windows**, a program finishes by calling ExitProcess, and Windows frees its memory and closes its files.'],
      },
      {
        kind: 'callout',
        tone: 'example',
        title: 'In the lab',
        paragraphs: ['Click **Metrics**, choose **Completion time** and press **Play**. Each ● shows the moment a program finishes, and its number is written next to it.'],
      },
    ],
    summary: ['Completion time is the moment a program finishes. Completion time minus arrival time gives the turnaround time.'],
  },
  {
    topicId: 'm04-preemptive',
    intro: 'Preemptive scheduling means the operating system can take the CPU away from a running program before it is done, and give it to another program. The first program is not lost. It goes back to the line and continues later from the same place.',
    blocks: [
      {
        kind: 'text',
        heading: 'topic.sections.why',
        paragraphs: [
          'Think of a shop with one cashier. A customer with a full cart is paying. Then a customer comes with only one bottle of water. The cashier pauses the full cart, sells the water in a few seconds, and then goes back to the full cart. The customer with the water does not have to wait a long time.',
          'Without this, one long program could keep the CPU for a long time, and every other program would have to wait. Your mouse and keyboard would stop reacting until the long program is done.',
        ],
      },
      {
        kind: 'text',
        heading: 'topic.sections.how',
        paragraphs: [
          'The computer has a timer that rings many times every second. Each time it rings, the operating system gets control and checks: should the running program continue, or should another program run now? It also checks when a new program arrives or a program wakes up.',
          'When the operating system takes the CPU away, it saves the program’s work, like the values in the CPU’s registers (the CPU’s small, fast storage), so the program can later continue from the same place. This saving and loading is called a context switch.',
          'The good side is that programs react quickly, and no program can keep the CPU forever. The bad side is that every switch costs a little time, and programs can be stopped at any moment, so data that programs share must be protected.',
        ],
      },
      {
        kind: 'text',
        heading: 'topic.sections.example',
        paragraphs: [
          'Program P1 arrives at second 0 and needs 8 seconds. Program P2 arrives at second 1 and needs only 4 seconds. The scheduler always runs the program with the least time left.',
          'P1 starts at second 0. At second 1, P2 arrives. P1 still needs 7 seconds, but P2 needs only 4. So the operating system takes the CPU from P1 and gives it to P2. P2 runs from 1 to 5 and finishes. Then P1 continues and runs from 5 to 12.',
          'P2 waited 0 seconds. P1 waited 4 seconds while P2 ran.',
        ],
      },
      {
        kind: 'callout',
        tone: 'note',
        title: 'In real systems',
        paragraphs: ['**Linux** and **Windows** are both preemptive. Linux gives each program a fair share of the CPU and switches when a program has had its share. Windows gives each thread a short turn and always runs the thread with the highest priority, so a more important thread takes the CPU right away.'],
      },
      {
        kind: 'callout',
        tone: 'example',
        title: 'In the lab',
        paragraphs: ['The link opens the **SRTF** method (Shortest Remaining Time First: the program with the least time left runs) with four programs. P1 and P2 are the same as in the example, and P3 and P4 arrive a little later. Press **Play** and watch P2 arrive at second 1 and take the CPU from P1. The step list says that P1 is preempted and goes back to the ready line.'],
      },
    ],
    summary: ['In preemptive scheduling, the operating system can stop a running program and give the CPU to another one. Programs react quickly, but switching costs a little time.'],
  },
  {
    topicId: 'm04-non-preemptive',
    intro: 'Non-preemptive scheduling means that once a program gets the CPU, it keeps it until it finishes or until it has to wait for something, like the disk. Nobody can take the CPU away from it in the middle.',
    blocks: [
      {
        kind: 'text',
        heading: 'topic.sections.why',
        paragraphs: [
          'Think of a barber. Once the barber starts cutting your hair, they finish your haircut before they start with the next person, even if the next person only wants a quick shave. This is simple and easy to plan, and the barber does not lose time switching between people.',
          'Non-preemptive scheduling works the same way. It is simple, and the computer loses very little time on switching.',
        ],
      },
      {
        kind: 'text',
        heading: 'topic.sections.how',
        paragraphs: [
          'The scheduler only makes a choice when the CPU becomes free: when the running program finishes, or when it stops to wait for the disk or the keyboard. Then it picks the next program from the line. First-Come, First-Served and Shortest Job First work like this.',
          'The good side is that there are very few switches, and a program is never stopped in the middle of its work. The bad side is that one long program can make all the others wait, even short ones. Programs that you use with the mouse and keyboard can feel slow.',
        ],
      },
      {
        kind: 'text',
        heading: 'topic.sections.example',
        paragraphs: [
          'These are the same programs as on the Preemptive Scheduling page. Program P1 arrives at second 0 and needs 8 seconds. Program P2 arrives at second 1 and needs only 4 seconds.',
          'P1 starts at second 0. At second 1, P2 arrives, but P1 keeps the CPU. P1 runs until second 8. Only then can P2 run, from 8 to 12.',
          'P2 waited 8 − 1 = 7 seconds, even though it needed only 4 seconds of work. With preemptive scheduling, P2 waited 0 seconds.',
        ],
      },
      {
        kind: 'callout',
        tone: 'note',
        title: 'In real systems',
        paragraphs: ['Old systems like Windows 3.1 and the old Mac OS worked like this. Each program had to give the CPU back by itself. If one program got stuck, the whole computer froze. Today **Linux** and **Windows** are preemptive, so one stuck program cannot freeze the others.'],
      },
      {
        kind: 'callout',
        tone: 'example',
        title: 'In the lab',
        paragraphs: ['The link opens **Shortest Job First**, which is non-preemptive, with the same four programs as the Preemptive Scheduling topic. P1 and P2 are the same as in the example. Press **Play** and watch P2 arrive at second 1 and wait until P1 is done at second 8. Then open the Preemptive Scheduling topic and compare the two.'],
      },
    ],
    summary: ['In non-preemptive scheduling, a program keeps the CPU until it finishes or waits. It is simple, but short programs can wait a long time.'],
  },
  lesson('m04-fcfs', 'First-Come, First-Served runs processes in the order they arrive. It is a simple FIFO queue and it is non-preemptive.', {
    how: ['New processes join the tail of the ready queue.', 'The process at the head runs until it blocks or exits.', 'A long job at the head delays all others — the **convoy effect**.'],
    pros: ['Very simple and fair in order.', 'No starvation.'],
    cons: ['High average waiting time when long jobs come first.', 'Bad for interactive systems.'],
    real: 'Linux SCHED_FIFO is FCFS among real-time tasks of the same priority.',
    lab: 'The convoy workload: one long job arrives first; the Metrics view shows the huge waiting times of the short jobs behind it.',
    summary: ['FIFO order, no preemption.', 'Suffers from the convoy effect.'],
  }),
  lesson('m04-sjf', 'Shortest Job First runs the ready process with the smallest next CPU burst. It gives the lowest average waiting time.', {
    how: ['When the CPU is free, pick the shortest next burst.', 'Non-preemptive: the chosen job finishes its burst.', 'The next burst must be predicted in real systems.'],
    pros: ['Optimal average waiting time (for known bursts).'],
    cons: ['Long jobs can starve if short jobs keep coming.', 'Burst lengths are not known in advance.'],
    lab: 'The ready structure in the right panel lists ready processes sorted by next burst; the top one runs next.',
    summary: ['Shortest burst first.', 'Optimal waiting time, risk of starvation.'],
  }),
  lesson('m04-srtf', 'Shortest Remaining Time First is the preemptive version of SJF: if a new process has less time left than the running one, it takes the CPU.', {
    how: ['On every arrival, compare the new job’s burst with the running job’s remaining time.', 'The shorter one runs; the other goes back to the ready queue.'],
    pros: ['Even lower average waiting time than SJF.'],
    cons: ['More context switches.', 'Long jobs can starve.'],
    lab: 'The right panel shows ready processes sorted by remaining time and the running process’s time left; watch a short arrival preempt it.',
    summary: ['Preemptive SJF.', 'Shortest remaining time always runs.'],
  }),
  lesson('m04-priority', 'Priority scheduling gives every process a priority number; the CPU goes to the highest priority. It can be preemptive or non-preemptive.', {
    how: ['In many textbooks a lower number means higher priority.', 'Equal priorities are served in FCFS order.', 'Low-priority processes may wait forever — **starvation**; **aging** fixes it.'],
    real: 'Windows: priorities 0–31 (16–31 real-time, 1–15 variable with boosts). Linux: real-time priorities 1–99 (SCHED_FIFO / SCHED_RR) above normal tasks with nice values −20 … 19.',
    lab: 'The right panel lists ready processes by priority; with aging on you see a waiting process’s priority improve (base → aged).',
    summary: ['Highest priority runs first.', 'Needs aging to avoid starvation.'],
  }),
  lesson('m04-round-robin', 'Round Robin gives every ready process a turn of at most one **time quantum**. When the quantum ends, the process goes to the tail of the queue.', {
    how: ['A timer interrupt fires when the quantum expires.', 'The running process is preempted and joins the tail.', 'Quantum too small → too many context switches; too large → behaves like FCFS.'],
    formula: [['Max wait before first run ≈ (n − 1) × q', 'With n processes and quantum q, nobody waits more than (n − 1) quanta for a turn.']],
    pros: ['Good response time, fair share of the CPU.'],
    cons: ['Higher average turnaround than SJF.', 'Overhead from frequent switches.'],
    real: 'Linux SCHED_RR is round robin among real-time tasks (default slice 100 ms). Windows gives threads of the same priority quanta in round-robin order.',
    lab: 'The right panel draws the ready queue as a ring with the quantum used; the timer counts down in the diagram.',
    summary: ['Each process gets one quantum per turn.', 'Choose the quantum carefully.'],
  }),
  lesson('m04-mlq', 'Multilevel Queue scheduling keeps several separate ready queues — for example system, interactive and batch processes — each with its own algorithm.', {
    how: ['A process is placed in one queue for its whole life.', 'Higher queues have absolute priority: a lower queue runs only when all higher queues are empty.', 'Each queue can use its own policy (e.g. RR for interactive, FCFS for batch).'],
    cons: ['Lower queues can starve.', 'A process cannot change queues.'],
    lab: 'The right panel shows the stacked queues with their policies; watch the lower queue run only when the upper one is empty.',
    summary: ['Several fixed queues with priorities.', 'Simple, but inflexible and starvation-prone.'],
  }),
  lesson('m04-mlfq', 'Multilevel Feedback Queue lets processes move between queues: CPU-hungry processes sink to lower levels, interactive ones stay on top.', {
    how: ['New processes start in the top queue with a short quantum.', 'Using a whole quantum moves a process down a level.', 'Lower levels have longer quanta; aging can move long waiters back up.'],
    pros: ['Learns from behaviour — no need to know burst times.', 'Good response for interactive jobs.'],
    cons: ['Many parameters to tune.'],
    real: 'Windows’ priority boosts and decay follow the same idea; older Linux and BSD schedulers were MLFQ-like.',
    lab: 'The right panel shows Q0, Q1, Q2 with their quanta; watch a long job drop one level after each full quantum.',
    summary: ['Queues with feedback.', 'Short jobs stay high, long jobs sink.'],
  }),
  lesson('m04-hrrn', 'Highest Response Ratio Next is non-preemptive and favours short jobs, but a job that waits long enough always gets its turn.', {
    formula: [['Response ratio = (waiting time + service time) ÷ service time', 'Grows while a job waits; the highest ratio runs next.']],
    how: ['At each decision, compute the ratio for every ready job.', 'Short jobs start with a high ratio; long jobs catch up by waiting.'],
    pros: ['No starvation, still prefers short jobs.'],
    cons: ['Needs service times in advance.'],
    lab: 'The right panel shows each ready process’s ratio with the numbers filled in.',
    summary: ['Ratio rises with waiting.', 'Fair compromise between SJF and FCFS.'],
  }),
  lesson('m04-dispatcher', 'The dispatcher gives the CPU to the process the scheduler picked. It does the context switch, switches to user mode and jumps to the right instruction.', {
    how: ['Save the old process’s registers in its PCB (task_struct / KTHREAD).', 'Load the new process’s registers and address space (CR3).', 'Return to user mode at the saved instruction.'],
    real: 'Linux has no separate dispatcher: `schedule()` ends with `context_switch()`. Windows’ dispatcher code (`KiSwapContext`) switches threads.',
    lab: '3D view: during a switch the old task’s registers travel over the memory bus into its task record and the new task’s registers come back.',
    summary: ['Scheduler chooses, dispatcher switches.', 'The switch itself costs time.'],
  }),
  lesson('m04-dispatch-latency', 'Dispatch latency is the time it takes to stop one process and start another. During that time no process makes progress.', {
    how: ['It includes saving and loading registers, switching the address space and returning to user mode.', 'Real switches take about 1–5 µs, plus the cost of cold caches and TLB entries afterwards.', 'Very short time slices make switching a large share of CPU time.'],
    real: 'Linux: `perf sched` and `vmstat` (cs column) show context switches. Windows: Performance Monitor → System → Context Switches/sec.',
    lab: 'Metrics view → Dispatch latency on the switch-cost workload: every switch is outlined and the share of time lost is computed.',
    summary: ['Switching is overhead.', 'More switches → less useful work.'],
  }),
  lesson('m04-starvation', 'Starvation happens when a ready process waits forever because others are always chosen before it.', {
    how: ['Typical with priority scheduling and SJF/SRTF when high-priority or short jobs keep arriving.', 'The process is not blocked — it is ready, it just never gets the CPU.'],
    note: 'Starvation is not deadlock: in a deadlock processes wait for each other; in starvation one process is simply always passed over.',
    lab: 'The starvation workload: a low-priority process L waits while high-priority processes keep arriving.',
    summary: ['Ready but never chosen.', 'Fixed with aging.'],
  }),
  lesson('m04-aging', 'Aging slowly raises the priority of a process the longer it waits, so every process eventually runs.', {
    how: ['Every few time units, a waiting process’s priority improves by one step.', 'Once it runs, its priority returns to normal.'],
    real: 'Windows raises the priority of threads that have been ready for about 4 seconds without running (the balance set manager). Linux’s fair scheduler gives waiting tasks the lowest virtual runtime instead.',
    lab: 'The Aging link opens the starvation workload with aging switched on: L gets the CPU instead of starving; the right panel shows its priority improving.',
    summary: ['Waiting raises priority.', 'The cure for starvation.'],
  }),
  lesson('m04-realtime-fundamentals', 'Real-time systems must finish work before deadlines. A correct result delivered too late is a failure.', {
    how: ['**Hard** real time: missing a deadline is unacceptable (airbag, pacemaker).', '**Soft** real time: occasional misses are tolerated (video playback).', 'Tasks are often periodic: every period T they need C time units before the deadline.'],
    formula: [['U = Σ Cᵢ ÷ Tᵢ', 'Total CPU demand of the periodic tasks; above 1 no schedule can meet all deadlines.']],
    real: 'Linux offers SCHED_FIFO, SCHED_RR and SCHED_DEADLINE (EDF with admission control); PREEMPT_RT shortens latencies. Windows has real-time priorities 16–31 but is not a hard real-time OS.',
    lab: 'The real-time lab draws each task’s periods, deadlines and the schedule for RMS and EDF.',
    summary: ['Deadlines matter as much as results.', 'Check utilization first.'],
  }),
  lesson('m04-rms', 'Rate Monotonic Scheduling gives periodic tasks fixed priorities: the shorter the period, the higher the priority.', {
    formula: [['U ≤ n(2^(1/n) − 1)', 'A sufficient test: below this bound (≈ 0.69 for many tasks) RMS meets all deadlines.']],
    how: ['Priorities never change.', 'Above the bound RMS may still work — a response-time analysis decides.', 'It is the best fixed-priority algorithm for these tasks.'],
    lab: 'The RMS task sets show one that meets every deadline and one above the bound that misses one.',
    summary: ['Shorter period = higher priority.', 'Guaranteed below the Liu & Layland bound.'],
  }),
  lesson('m04-edf', 'Earliest Deadline First always runs the task whose deadline is nearest. Priorities change as deadlines move.', {
    formula: [['U ≤ 1', 'For independent periodic tasks with deadline = period, EDF meets all deadlines whenever total utilization is at most 100%.']],
    how: ['At each decision, pick the earliest absolute deadline.', 'It can schedule task sets that RMS cannot.'],
    real: 'Linux SCHED_DEADLINE is EDF with admission control (a task must declare runtime, deadline and period).',
    lab: 'Run the same task set with RMS and EDF: EDF meets the deadline RMS missed.',
    summary: ['Nearest deadline first.', 'Optimal on one CPU: works up to 100% utilization.'],
  }),
  lesson('m04-multiprocessor-scheduling', 'With several cores, the OS must also decide **where** each process runs and keep the load balanced.', {
    how: ['Usually each core has its own run queue (less locking).', 'A new process goes to a lightly loaded core.', 'Idle cores pull work from busy ones (pull migration); periodic checks push work (push migration).', 'Keeping a process on the same core keeps its caches warm (**processor affinity**).'],
    real: 'Linux: one run queue per CPU, load balancing across scheduling domains, `taskset` for affinity. Windows: per-processor ready lists, ideal processor, `SetThreadAffinityMask`.',
    lab: 'Choose 2 or 4 CPUs: each core gets its own run queue; the 3D die shows each core with its own registers and timer.',
    summary: ['Per-core queues plus load balancing.', 'Affinity keeps caches warm.'],
  }),
  lesson('m04-fair-share', 'Fair-share scheduling gives each process (or user) a share of the CPU instead of strict priority. Lottery scheduling does it with random tickets.', {
    how: ['Each process holds tickets; every quantum a random ticket picks who runs.', 'A process with twice the tickets gets about twice the CPU time.', 'Group fair-share divides CPU time between users first, then among their processes.'],
    real: 'Linux’s fair scheduler (CFS, now EEVDF) gives every task a share weighted by its nice value; cgroups share CPU between groups. Windows has fair-share scheduling for Remote Desktop sessions and CPU rate limits for job objects.',
    lab: 'The lottery workload: the right panel draws a ticket wheel with each process’s share.',
    summary: ['Share of CPU proportional to tickets or weight.', 'Linux CFS/EEVDF is a fair-share scheduler.'],
  }),
]);
