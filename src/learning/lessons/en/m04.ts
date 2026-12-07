import { collect } from './build';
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
  {
    "topicId": "m04-fcfs",
    "intro": "First-Come, First-Served (FCFS) is the simplest way to share the CPU. The program that arrives first gets the CPU first, and it keeps the CPU until it finishes or has to wait for something like the disk. Then the next program in the line runs.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a line at a bank. The person who came first is served first. Nobody can skip the line, and the clerk finishes with one person before calling the next. It is easy to understand, and everyone feels it is fair.",
          "But think of a narrow road where a slow truck drives in front. All the fast cars behind it must drive slowly too. FCFS has the same problem. One long program at the front of the line makes all the short programs behind it wait. This is called the convoy effect."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "New programs join the end of the ready line. When the CPU is free, the scheduler takes the program at the front of the line. That program runs until it finishes or until it stops to wait for the disk or the keyboard. FCFS is non-preemptive: nobody can take the CPU away in the middle.",
          "FCFS never leaves a program waiting forever, because every program reaches the front of the line one day. But the average waiting time can be very large when a long program comes first."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Three programs arrive at second 0 in this order: P1 needs 24 seconds, P2 needs 3 seconds and P3 needs 3 seconds.",
          "**What FCFS does.** P1 came first, so it runs from 0 to 24. P2 runs from 24 to 27. P3 runs from 27 to 30. The waiting times are 0, 24 and 27 seconds. The average waiting time is (0 + 24 + 27) ÷ 3 = 17 seconds.",
          "**If the order were different.** If P2 and P3 had come first, they would wait 0 and 3 seconds, and P1 would wait 6 seconds. The average would be (0 + 3 + 6) ÷ 3 = 3 seconds.",
          "Two short programs of 3 seconds waited 24 and 27 seconds, only because a long program was in front of them. This is the convoy effect."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "When you print many documents, the printer prints them in the order you sent them. That is FCFS, in both **Linux** and **Windows**. For the CPU, Linux has a mode called SCHED_FIFO for real-time programs: programs with the same priority run in FCFS order. Normal programs in Linux and Windows do not use FCFS, because one long program would make the whole computer feel stuck."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the same three programs. Press **Play** and watch P2 and P3 wait behind P1 in the ready line. Then click **Metrics** and choose **Waiting time** to see their long amber waits."
        ]
      }
    ],
    "summary": [
      "FCFS runs programs in the order they arrive. It is simple and fair, but one long program in front makes everyone wait."
    ]
  },
  {
    "topicId": "m04-sjf",
    "intro": "Shortest Job First (SJF) gives the CPU to the ready program that needs the least CPU time. When the CPU is free, the scheduler looks at all the waiting programs and picks the shortest one. The chosen program then runs until it is done.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a printer in an office. One person wants to print 1 page and another person wants to print 100 pages. If the 1-page job goes first, that person waits only a few seconds, and the 100-page person waits only a few seconds more. If the 100-page job goes first, the 1-page person waits a long time for nothing.",
          "SJF uses this idea. Short programs finish quickly and leave the line, so fewer programs are waiting at the same time. This gives the lowest possible average waiting time."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each time the CPU becomes free, the scheduler checks the burst time of every ready program (the time it needs on the CPU) and picks the smallest one. SJF is non-preemptive: if a shorter program arrives while another program is running, it must wait until the running program is done.",
          "There are two problems. First, the computer does not know how long a program will need, so it has to guess from the past. Second, if short programs keep arriving, a long program may wait a very long time, because there is always someone shorter."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Four programs arrive at second 0. P1 needs 6 seconds, P2 needs 8, P3 needs 7 and P4 needs 3.",
          "**What SJF does.** It sorts them from shortest to longest: P4 (3), P1 (6), P3 (7), P2 (8). P4 runs from 0 to 3. P1 runs from 3 to 9. P3 runs from 9 to 16. P2 runs from 16 to 24. The waiting times are 0, 3, 9 and 16. The average waiting time is (0 + 3 + 9 + 16) ÷ 4 = 7 seconds.",
          "**The same programs with FCFS (P1, P2, P3, P4).** The waiting times are 0, 6, 14 and 21. The average waiting time is (0 + 6 + 14 + 21) ÷ 4 = 10.25 seconds.",
          "Only the order changed, and the average waiting time went down from 10.25 to 7 seconds."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** do not use SJF for normal programs, because they cannot know how long a program will run. Some job systems on big university computers ask each user how long their job will take, and they use that number to plan which jobs go first."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the same four programs. On the right, the ready line is sorted by burst time, so the shortest program is at the top. Press **Play** and watch the top program run each time the CPU becomes free."
        ]
      }
    ],
    "summary": [
      "SJF runs the shortest ready program first. It gives the lowest average waiting time, but long programs can wait a long time."
    ]
  },
  {
    "topicId": "m04-srtf",
    "intro": "Shortest Remaining Time First (SRTF) is the preemptive version of Shortest Job First. The program with the least time left always runs. If a new program arrives that needs less time than what the running program still needs, the new program takes the CPU right away.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of an office printer that can pause. It is printing a 50-page report. Then someone sends a 2-page letter. The printer pauses the report, prints the 2 pages, and then continues the report from where it stopped. The person with the letter waits only a moment.",
          "SRTF does the same with the CPU. Short programs never get stuck behind long ones, so the average waiting time is even lower than with SJF."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Every time a new program arrives, the scheduler compares two numbers: the time the new program needs and the time the running program still needs. The smaller one gets the CPU. The other one goes back to the ready line and keeps the work it has already done.",
          "The bad side is the same as SJF: the computer must guess how long programs need, and long programs can wait a long time when short ones keep coming. SRTF also switches between programs more often, and every switch costs a little time."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "P1 arrives at second 0 and needs 8 seconds. P2 arrives at 1 and needs 4. P3 arrives at 2 and needs 9. P4 arrives at 3 and needs 5.",
          "**Second 0.** Only P1 is here, so P1 runs.",
          "**Second 1.** P2 arrives and needs 4. P1 still needs 7. 4 is smaller, so P2 takes the CPU.",
          "**Seconds 2 and 3.** P3 (needs 9) and P4 (needs 5) arrive. P2 still needs less than both of them, so P2 keeps running and finishes at second 5.",
          "**Second 5.** P1 needs 7, P3 needs 9 and P4 needs 5. P4 is the smallest, so it runs from 5 to 10. Then P1 runs from 10 to 17, and P3 runs from 17 to 26.",
          "The waiting times are P1: 9, P2: 0, P3: 15 and P4: 2. The average is (9 + 0 + 15 + 2) ÷ 4 = 6.5 seconds. With non-preemptive SJF, the same programs wait 7.75 seconds on average."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** do not use SRTF, because they do not know how long programs will need. But the idea is close to what they do: a program that needs only a little CPU time, like a text editor, gets the CPU quickly when it wakes up."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the same four programs. On the right, the ready line is sorted by time left, and the running program shows how much it still needs. Press **Play** and watch P2 take the CPU from P1 at second 1."
        ]
      }
    ],
    "summary": [
      "SRTF always runs the program with the least time left, and a shorter newcomer takes the CPU right away."
    ]
  },
  {
    "topicId": "m04-priority",
    "intro": "In priority scheduling, every program has a priority number, and the CPU goes to the program with the highest priority. In this lab, like in many books, a smaller number means a higher priority, so priority 1 runs before priority 5.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a hospital emergency room. A person with a heart attack is treated before a person with a small cut, even if the person with the cut came first. The doctors decide by how serious the case is, not by who came first.",
          "Computers do the same. Some programs are more important. For example, the program that plays your music should not stop because a big file is being copied in the background."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When the CPU is free, the scheduler picks the ready program with the highest priority. If two programs have the same priority, the one that came first goes first.",
          "Priority scheduling can be non-preemptive (the running program finishes first) or preemptive (a more important program that arrives takes the CPU right away).",
          "The danger is that a program with a low priority may never run, if more important programs keep coming. This is called starvation. The fix is called aging: the longer a program waits, the more its priority goes up."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Five programs arrive at second 0. Here they are with the CPU time they need and their priority: P1 needs 10 (priority 3), P2 needs 1 (priority 1), P3 needs 2 (priority 4), P4 needs 1 (priority 5) and P5 needs 5 (priority 2).",
          "**The order by priority.** P2 (priority 1) runs from 0 to 1. P5 (priority 2) runs from 1 to 6. P1 (priority 3) runs from 6 to 16. P3 (priority 4) runs from 16 to 18. P4 (priority 5) runs from 18 to 19.",
          "The waiting times are P2: 0, P5: 1, P1: 6, P3: 16 and P4: 18. The average is (0 + 1 + 6 + 16 + 18) ÷ 5 = 8.2 seconds. P4 needed only 1 second, but it waited 18 seconds because it had the lowest priority."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Windows** uses priorities from 0 to 31, and the thread with the highest number always runs first. Normal programs use levels 1 to 15, and levels 16 to 31 are for real-time work. **Linux** has real-time priorities from 1 to 99, which always run before normal programs. Normal programs in Linux have a “nice” value from −20 to 19. A program with a lower nice value gets a bigger share of the CPU, but it does not block the others completely."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the same five programs. On the right, the ready line is sorted by priority, so the top program runs next. Press **Play** and watch P4 wait until the end."
        ]
      }
    ],
    "summary": [
      "Priority scheduling runs the most important program first. Low-priority programs can starve, and aging fixes that."
    ]
  },
  {
    "topicId": "m04-round-robin",
    "intro": "Round Robin (RR) gives every ready program a short turn on the CPU, one after another. The length of one turn is called the time quantum. When a program’s turn ends and it is not done, it goes to the back of the line and waits for its next turn.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of children sharing one video game controller. Each child plays for 4 minutes and then passes the controller to the next child. After the last child, it goes back to the first one. Nobody has to wait for another child to finish the whole game.",
          "This is why Round Robin is good for computers where people work with the keyboard and mouse. Every program gets the CPU often, so every program reacts quickly."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The ready programs stand in a circle. The scheduler gives the CPU to the first one and starts a timer. When the timer ends, the program is stopped and goes to the back of the line. If a program finishes or waits for the disk before its turn ends, the next program starts right away.",
          "The length of the turn matters. If the turn is very short, the computer spends a lot of time switching between programs instead of doing work. If the turn is very long, Round Robin becomes like First-Come, First-Served, and programs wait a long time again."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "Longest wait for the first turn = (number of programs − 1) × turn length",
            "meaning": "Example: 3 programs and turns of 4 seconds. (3 − 1) × 4 = 8 seconds."
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "P1 needs 24 seconds, P2 needs 3 seconds and P3 needs 3 seconds. They all arrive at second 0. One turn is 4 seconds.",
          "**First round.** P1 runs from 0 to 4 and is not done, so it goes to the back of the line. P2 runs from 4 to 7 and finishes, because it needed only 3 seconds. P3 runs from 7 to 10 and finishes.",
          "**After that.** Only P1 is left, so it gets one turn after another and finishes at second 30.",
          "P2 and P3 got their first turn at seconds 4 and 7. With First-Come, First-Served, they would have waited until seconds 24 and 27. With 3 programs and turns of 4 seconds, no program waits more than (3 − 1) × 4 = 8 seconds for its first turn."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** has a mode called SCHED_RR for real-time programs: programs with the same priority take turns of 100 milliseconds each. **Windows** gives every thread a quantum (a short turn), and threads with the same priority take turns in a circle."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the same three programs. On the right, the ready line is drawn as a circle, and you can see how much of the current turn is used. Press **Play** and watch P1 go to the back after 4 seconds."
        ]
      }
    ],
    "summary": [
      "Round Robin gives each program a short turn in a circle. Every program reacts quickly, but the turn length must be chosen well."
    ]
  },
  {
    "topicId": "m04-mlq",
    "intro": "Multilevel Queue (MLQ) scheduling uses more than one ready line. Each kind of program has its own line. For example, programs that you use with the keyboard and mouse go into one line, and long background jobs go into another. The upper line is always served first.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of check-in at an airport. There is a business-class line and an economy line. The staff always serve the business-class line first. They serve the economy line only when nobody is waiting in the business-class line. A person cannot move from one line to the other.",
          "Computers use this to keep important programs fast. The programs you use with the keyboard and mouse should never wait behind a long background job."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each program is put into one line when it starts, and it stays in that line until it finishes. Each line can use its own method. In this lab, line 0 is for interactive programs and uses Round Robin with turns of 2 seconds. Line 1 is for batch programs (long jobs that nobody watches) and uses First-Come, First-Served.",
          "A program in line 1 runs only when line 0 is empty. If a program arrives in line 0 while a line 1 program is running, it takes the CPU right away.",
          "The bad side is that programs in the lower line can wait a very long time, if the upper line is always busy."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "B1 is a batch program that arrives at second 0 and needs 6 seconds. I1 is an interactive program that arrives at second 1 and needs 2 seconds. I2 is interactive, arrives at 2 and needs 3. B2 is a batch program that arrives at 3 and needs 4. I3 is interactive, arrives at 8 and needs 2.",
          "**Second 0.** Only B1 is here, so B1 runs.",
          "**Second 1.** I1 arrives in the upper line, so it takes the CPU from B1. I1 runs from 1 to 3. Then I2 runs from 3 to 6.",
          "**Second 6.** The upper line is empty, so a batch program can run again. B1 continues.",
          "**Second 8.** I3 arrives in the upper line and takes the CPU from B1 again. When I3 is done at second 10, the batch programs continue.",
          "The interactive programs never waited more than 1 second. The batch programs waited, because they always come second."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** has scheduling classes that work like a multilevel queue: deadline programs first, then real-time programs, then normal programs, then idle programs. A lower class runs only when the higher classes have nothing to run. **Windows** keeps a separate ready line for each of its 32 priority levels and always serves the highest line that is not empty."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the same five programs. On the right, you see the two lines on top of each other. Press **Play** and watch B1 stop each time an interactive program arrives."
        ]
      }
    ],
    "summary": [
      "Multilevel Queue uses separate lines for different kinds of programs. The upper line is always served first, so the lower line can wait a long time."
    ]
  },
  {
    "topicId": "m04-mlfq",
    "intro": "Multilevel Feedback Queue (MLFQ) also uses several ready lines, but programs can move between them. Every new program starts in the top line. If a program uses a lot of CPU time, it moves down to a lower line. Short and interactive programs stay at the top and get the CPU quickly.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a help desk. Every person goes to the front desk first. If your question is quick, they answer it right away. If your problem takes a long time, they send you to the back office, where long cases are handled. The front desk stays free for quick questions.",
          "MLFQ does not need to know how long a program will run. It learns it by watching: a program that uses its whole turn is probably a long program, so it moves down."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "In this lab there are three lines. Line Q0 gives turns of 2 seconds, line Q1 gives turns of 4 seconds, and line Q2 lets a program run until it is done. A new program starts in Q0.",
          "If a program uses its whole turn and is still not done, it moves down one line. If it finishes or waits for the disk before its turn ends, it stays where it is. A lower line runs only when all the lines above it are empty.",
          "The bad side is that MLFQ has many settings to choose, like the number of lines and the turn lengths. Long programs can also wait a long time when many short programs arrive, so real systems sometimes move them back up."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "“Long” arrives at second 0 and needs 12 seconds. S1 arrives at second 1 and needs 2 seconds. S2 arrives at second 3 and needs 1 second.",
          "**Second 0.** Long starts in Q0 and runs for its whole turn of 2 seconds. It is not done, so it moves down to Q1.",
          "**Second 2.** S1 is waiting in Q0, which is above Q1, so S1 runs. It needs exactly 2 seconds and finishes at second 4.",
          "**Second 4.** S2 is in Q0. It runs and finishes at second 5.",
          "**Second 5.** Q0 is empty, so Long runs again, now in Q1 with a turn of 4 seconds. If it uses all of that turn, it moves down to Q2.",
          "The short programs finished in their first turn, at the top. The long program moved down by itself, without anyone telling the scheduler that it was long."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Windows** uses the same idea. When a thread wakes up after waiting for the keyboard or the disk, Windows raises its priority for a short time. After each full turn, the raised priority drops by one level. **Linux** does not use MLFQ. It keeps normal programs fair by counting how much CPU time each one has used."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens these programs and one more short program, S3. On the right, you see Q0, Q1 and Q2 with their turn lengths. Press **Play** and watch Long drop down one line after each full turn."
        ]
      }
    ],
    "summary": [
      "MLFQ moves programs that use a lot of CPU time down to lower lines, so short programs stay at the top and finish quickly."
    ]
  },
  {
    "topicId": "m04-hrrn",
    "intro": "Highest Response Ratio Next (HRRN) picks the next program with a simple number called the response ratio. Short programs get a high number. A long program’s number grows while it waits, so in the end it also gets its turn. HRRN is non-preemptive.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a small bakery with one baker. The baker likes to do small orders first, because they are quick. But if a customer with a big order has waited a very long time, it is not fair to keep them waiting, so the baker serves them next.",
          "HRRN does this with numbers. It likes short programs, like Shortest Job First, but it never lets a long program wait forever."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "Response ratio = (waiting time + service time) ÷ service time",
            "meaning": "Service time is the CPU time the program needs. Example: waited 5, needs 4. (5 + 4) ÷ 4 = 2.25."
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each time the CPU becomes free, the scheduler calculates the response ratio for every waiting program and picks the one with the highest ratio. A program that just arrived has a ratio of 1. The longer it waits, the higher its ratio becomes. A short program’s ratio grows faster, because its service time (the CPU time it needs) is small.",
          "The bad side is that HRRN, like Shortest Job First, needs to know how long each program will run."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A arrives at 0 and needs 3 seconds. B arrives at 2 and needs 6. C arrives at 4 and needs 4. D arrives at 6 and needs 5. E arrives at 8 and needs 2.",
          "**Second 0.** Only A is here. A runs from 0 to 3. At second 3 only B is waiting, so B runs from 3 to 9.",
          "**Second 9.** C, D and E are waiting. C has waited 5 seconds: (5 + 4) ÷ 4 = 2.25. D has waited 3 seconds: (3 + 5) ÷ 5 = 1.6. E has waited 1 second: (1 + 2) ÷ 2 = 1.5. C has the highest ratio, so C runs from 9 to 13.",
          "**Second 13.** D has waited 7 seconds: (7 + 5) ÷ 5 = 2.4. E has waited 5 seconds: (5 + 2) ÷ 2 = 3.5. E has the highest ratio, so E runs from 13 to 15. Then D runs from 15 to 20.",
          "C ran before the shorter E, because C had waited longer. Then E, the short one, ran before D."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** and **Windows** do not use HRRN, because they do not know how long programs will run. But Windows uses a similar idea against long waits: if a ready thread has not run for about 4 seconds, Windows raises its priority for one turn."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the same five programs. On the right, every waiting program shows its ratio with the numbers filled in. Press **Play** and stop at second 9 and second 13 to check the numbers above."
        ]
      }
    ],
    "summary": [
      "HRRN picks the program with the highest response ratio. Short programs go first, and waiting raises the ratio, so nobody waits forever."
    ]
  },
  {
    "topicId": "m04-dispatcher",
    "intro": "The dispatcher is the part of the operating system that actually gives the CPU to a program. The scheduler decides which program runs next. The dispatcher does the work: it saves the old program’s place, loads the new program’s place, and lets the new program run.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a theater. The director decides which actor goes on stage next. That is the scheduler. The stage crew does the work: they take the old actor’s things off the stage, put the new actor’s things in place, and open the curtain. That is the dispatcher.",
          "Without the dispatcher, the scheduler’s choice would do nothing. And if the old program’s place were not saved, it could never continue later."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "When the dispatcher switches from one program to another, it does these steps. First, it saves the old program’s registers (the CPU’s small, fast storage, including which instruction the program was at) into the old program’s record in memory. Second, it switches to the new program’s memory map, so the CPU sees the new program’s memory. Third, it loads the new program’s saved registers into the CPU. Last, it switches the CPU back to user mode and jumps to the instruction where the new program stopped before.",
          "This whole switch is called a context switch. While it happens, no program makes progress, so it should be as fast as possible."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "P1 is running. It is at instruction 120 of its code, and one of its registers holds the number 7. The timer rings and the scheduler chooses P2.",
          "**Save.** The dispatcher writes “instruction 120” and “7” into P1’s record in memory.",
          "**Load.** P2 stopped earlier at instruction 45 with the number 3 in that register. The dispatcher puts these values back into the CPU and switches to P2’s memory.",
          "**Run.** The CPU continues P2 at instruction 45, with the number 3, as if it had never stopped. Later, when P1 gets the CPU again, it continues at instruction 120 with the number 7."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "In **Linux**, there is no separate program called the dispatcher. The kernel function schedule() picks the next task, and then context_switch() does the switch. In **Windows**, the part of the kernel called the dispatcher chooses the next thread and switches to it."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens a Round Robin run, so there are many switches. In the 3D view, at each switch, watch the old program’s register values travel to its record in memory, and the new program’s values come back into the CPU."
        ]
      }
    ],
    "summary": [
      "The scheduler chooses the next program, and the dispatcher switches to it by saving the old program’s place and loading the new one."
    ]
  },
  {
    "topicId": "m04-dispatch-latency",
    "intro": "Dispatch latency is the time the dispatcher needs to stop one program and start another. During this time, the CPU does no useful work for any program. It is very short, but it happens many times every second.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a football match. When a team changes a player, the game stops for a moment while one player leaves the field and another one comes in. One change is not a problem. But if the team changed players every minute, there would be very little football.",
          "Computers are the same. A few switches are fine. But if programs get very short turns, the CPU spends a big part of its time switching instead of working."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Dispatch latency includes saving the old program’s registers, switching to the new program’s memory, loading the new program’s registers and going back to user mode. On a modern computer this takes a few microseconds (a microsecond is one millionth of a second).",
          "After the switch, the new program is also a little slow at first, because the CPU’s cache (its small, fast memory) still holds the old program’s data."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "Time lost = switch time ÷ (turn length + switch time)",
            "meaning": "Example: switch 1, turn 1. 1 ÷ (1 + 1) = one half, so 50% is lost."
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "**Normal turns.** A switch takes 5 microseconds, and each turn is 4,000 microseconds (4 milliseconds). The time lost is 5 ÷ (4,000 + 5), which is about 0.1%. Almost all the time is useful work.",
          "**Very short turns.** Now each turn is only 10 microseconds. The time lost is 5 ÷ (10 + 5) = 1 ÷ 3, which is about 33%. One third of the CPU time is lost to switching.",
          "**In the lab.** Each turn is 1 time unit and each switch also costs 1 unit. The time lost is 1 ÷ (1 + 1) = 50%. Half of the time, no program is running."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "In **Linux**, the command vmstat shows how many context switches happen every second (the “cs” column). In **Windows**, Performance Monitor shows the same number as “Context Switches/sec”. A normal computer does thousands of switches every second."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens three programs with very short turns, where every switch costs 1 time unit. In **Metrics** with **Dispatch latency**, every switch is outlined on the CPU row, and the lab shows how much of the time was lost."
        ]
      }
    ],
    "summary": [
      "Dispatch latency is the time lost on each switch. More switches mean less time for real work."
    ]
  },
  {
    "topicId": "m04-starvation",
    "intro": "Starvation happens when a program is ready to run but never gets the CPU, because the scheduler always chooses other programs first. The program is not broken and it is not waiting for the disk. It is simply always passed over.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a person who wants to cross a busy road where there is no traffic light. Cars keep coming, one after another. The person is ready to cross, but there is never a gap, so they wait and wait.",
          "This can happen inside a computer too. If important programs keep arriving, a less important program may wait for a very long time, or even forever."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Starvation happens with methods that always prefer some programs. With priority scheduling, a low-priority program can starve when high-priority programs keep coming. With Shortest Job First, a long program can starve when short programs keep coming.",
          "Starvation is not the same as deadlock. In a deadlock, programs wait for each other and none of them can continue. In starvation, the other programs run fine, and only the unlucky program waits."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "L is a low-priority program (priority 5) that arrives at second 0 and needs 3 seconds. High-priority programs (priority 1) H1 to H6 arrive at seconds 0, 2, 4, 6, 8 and 10, and each one needs 2 seconds.",
          "**Seconds 0 to 12.** Every time one high-priority program finishes, the next one has just arrived. The CPU is always busy with high-priority programs, so L never runs.",
          "**Second 12.** The last high-priority program finishes. Only now does L run, from 12 to 15.",
          "L needed only 3 seconds of work, but it waited 12 seconds. If high-priority programs kept coming forever, L would never run at all."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Windows** has a helper that checks the ready threads every second. If a thread has been ready for about 4 seconds without running, Windows raises its priority for one turn, so it cannot starve. **Linux** shares the CPU fairly between normal programs, so a normal program always gets its turn."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the same programs. Press **Play** and watch L stay in the ready line while H1 to H6 run one after another."
        ]
      }
    ],
    "summary": [
      "Starvation means a ready program never gets the CPU because others are always chosen first. Aging is the fix."
    ]
  },
  {
    "topicId": "m04-aging",
    "intro": "Aging is the fix for starvation. The longer a program waits, the higher its priority becomes. In the end, even a program that started with a low priority becomes important enough to run.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of an office where people are served by importance. A person with a simple request might wait all day, because important visitors keep coming. Now the office adds a rule: every half hour you wait, you move up one step. After a few hours, even the simple request reaches the top.",
          "Aging is this rule. Nobody waits forever, but important programs still go first most of the time."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Every few seconds, the scheduler raises the priority of every program that is still waiting. When a program finally runs, its priority goes back to its normal value."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "These are the same programs as on the Starvation page. L has priority 5 and needs 3 seconds. High-priority programs with priority 1 keep arriving. Now aging is on: every 2 seconds of waiting, L’s priority improves by one step. Remember that a smaller number means a higher priority.",
          "**Without aging.** L waits until second 12.",
          "**With aging.** At second 2, L’s priority goes from 5 to 4. At second 4 it becomes 3. At second 6 it becomes 2. At second 8 it becomes 1, the same level as the high-priority programs. L has waited longer than the program that just arrived, so L gets the CPU at second 8. After that turn its priority goes back to 5, but it keeps aging and finishes at second 13.",
          "L first ran at second 8 instead of second 12, and it finished at second 13 instead of second 15."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Windows** does aging with a helper that checks every second. A thread that has been ready for about 4 seconds without running gets a high priority for one turn. **Linux** does not need aging for normal programs. It counts how much CPU time each program has used, and the program that has used the least runs next, so a waiting program soon becomes the next one."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the starvation programs with aging on. On the right, L’s priority is shown changing, for example 5 → 3. Press **Play** and see that L runs earlier than on the Starvation page."
        ]
      }
    ],
    "summary": [
      "Aging raises the priority of a program the longer it waits, so every program gets the CPU in the end."
    ]
  },
  {
    "topicId": "m04-realtime-fundamentals",
    "intro": "In a real-time system, a program must finish its work before a deadline. The answer must be correct and also on time. A correct answer that comes too late is a failure.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a car’s airbag. When the car crashes, the airbag must open within a few thousandths of a second. If it opens one second later, it is useless, even though it opened.",
          "Now think of a video. The player must show a new picture about every 33 milliseconds (30 pictures every second). If one picture is a little late, you see a small jump, but nothing bad happens.",
          "These two examples show the two kinds of real-time systems. In hard real time, like the airbag, a missed deadline is not allowed. In soft real time, like the video, a missed deadline is bad but not dangerous."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Many real-time programs repeat their work regularly. Each one has a period (how often it must run) and a CPU time (how long it needs each time). Its deadline is usually the end of its period. For example, a sensor program might need to run for 20 milliseconds every 50 milliseconds.",
          "Before anything else, we check the total CPU load, called utilization. If the programs together need more than 100% of the CPU, no method can meet all the deadlines."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "Utilization = CPU time ÷ period, added for all programs",
            "meaning": "Example: 20 ÷ 50 + 35 ÷ 100 = 0.40 + 0.35 = 0.75, so 75% of the CPU."
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "P1 needs 20 milliseconds every 50 milliseconds. P2 needs 35 milliseconds every 100 milliseconds.",
          "**P1’s share.** 20 ÷ 50 = 0.40, so P1 uses 40% of the CPU.",
          "**P2’s share.** 35 ÷ 100 = 0.35, so P2 uses 35% of the CPU.",
          "The total is 0.40 + 0.35 = 0.75, so the programs use 75% of the CPU. This is less than 100%, so it is possible to meet all the deadlines. Which method we use decides if we really do."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** has special modes for real-time programs: SCHED_FIFO, SCHED_RR and SCHED_DEADLINE. The PREEMPT_RT option makes the kernel react faster, and it is used in robots and factory machines. **Windows** has real-time priorities from 16 to 31, but it is not a hard real-time system, so it cannot promise that every deadline is met."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the real-time lab with the same two programs. Each row shows when a program’s work arrives, its deadline and when it runs. Press **Play** and check that every piece of work finishes before its deadline."
        ]
      }
    ],
    "summary": [
      "In real-time systems, work must finish before its deadline. First check that the total CPU load is not more than 100%."
    ]
  },
  {
    "topicId": "m04-rms",
    "intro": "Rate Monotonic Scheduling (RMS) is a way to schedule repeating real-time programs. Each program gets a fixed priority: the shorter its period (the more often it must run), the higher its priority. These priorities never change.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a nurse with two patients. One patient must be checked every 50 minutes, and the other every 100 minutes. The patient who needs checks more often has less time to spare, so the nurse gives that patient priority.",
          "RMS uses this simple rule. It is easy to build, because each program gets one priority at the start and keeps it."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The program with the shortest period gets the highest priority. When a higher-priority program’s new work arrives, it takes the CPU from a lower-priority program right away.",
          "There is a simple test. If the total CPU load is below a certain limit, RMS will meet every deadline. For 2 programs the limit is 0.83 (83%). For 3 programs it is 0.78. For many programs it gets close to 0.69. Above the limit, RMS may still work, but it is not certain, and we must check the timeline."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "Load limit for n programs = n × (2^(1/n) − 1)",
            "meaning": "n is the number of programs, and 2^(1/n) is the n-th root of 2. For 2 programs: 2 × (1.414 − 1) = 0.83. For many programs, about 0.69."
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "**A set that works.** P1 needs 20 every 50, and P2 needs 35 every 100. The load is 0.40 + 0.35 = 0.75, which is below 0.83. P1 has the shorter period, so it has the higher priority. P1 runs from 0 to 20. P2 runs from 20 to 50. At 50, P1’s new work arrives and takes the CPU, so P1 runs from 50 to 70. P2 then finishes its last 5 from 70 to 75, before its deadline of 100.",
          "**A set that fails.** P1 needs 25 every 50, and P2 needs 35 every 80. The load is 0.50 + 0.44 = 0.94, which is above 0.83. P1 runs from 0 to 25. P2 runs from 25 to 50 and has done 25 of its 35. At 50, P1 takes the CPU again until 75. P2 runs from 75 to 80, so it has done only 30 of its 35 at its deadline of 80. P2 misses its deadline."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "In **Linux**, you can build RMS yourself with SCHED_FIFO: give each real-time program a fixed priority, with higher numbers for programs with shorter periods. **Windows** real-time priorities (16 to 31) can be used the same way, but Windows cannot promise that every deadline is met."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the set that works. Press **Play** and watch P1 take the CPU from P2 at 50. Then choose the task set “RMS misses a deadline, EDF does not” and see P2 miss its deadline at 80."
        ]
      }
    ],
    "summary": [
      "RMS gives higher priority to programs that must run more often. Below the load limit, every deadline is met."
    ]
  },
  {
    "topicId": "m04-edf",
    "intro": "Earliest Deadline First (EDF) always runs the program whose deadline is closest. Priorities are not fixed. They change all the time, as deadlines come closer.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a student with homework. One assignment is due tomorrow and another is due next week. The student does the one due tomorrow first. Next week, the other one will be the closest, and it will be done then.",
          "EDF uses the same rule. It can use the CPU fully: if the total load is 100% or less, EDF meets every deadline. RMS cannot promise that."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Every time new work arrives or work finishes, the scheduler looks at all the waiting work and picks the one with the closest deadline. If new work arrives with a closer deadline than the running work, it takes the CPU."
        ]
      },
      {
        "kind": "formula",
        "formulas": [
          {
            "expr": "EDF meets all deadlines when the load ≤ 1",
            "meaning": "Example: 25 ÷ 50 + 35 ÷ 80 = 0.50 + 0.44 = 0.94, which is less than 1."
          }
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "These are the programs that failed on the RMS page. P1 needs 25 every 50, and P2 needs 35 every 80. The load is 0.94, which is less than 1.",
          "**Time 0.** P1’s deadline is 50 and P2’s is 80. 50 is closer, so P1 runs from 0 to 25. Then P2 runs from 25 to 50 and has done 25 of its 35.",
          "**Time 50.** P1’s new work arrives with a deadline of 100. P2’s deadline of 80 is closer, so P2 keeps the CPU and finishes at 60, before 80. This is where RMS failed, because RMS gave the CPU to P1.",
          "**Time 60.** P1 runs from 60 to 85 and finishes before its deadline of 100. Every deadline is met."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** has SCHED_DEADLINE, which is EDF. A program tells Linux how much CPU time it needs, its deadline and its period. Linux first checks that all the programs together fit on the CPU, and refuses a program that would not fit. **Windows** has no EDF mode."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the same two programs with EDF. Press **Play** and watch P2 keep the CPU at time 50. Then switch the method to RMS and see the deadline missed at 80."
        ]
      }
    ],
    "summary": [
      "EDF always runs the work with the closest deadline. On one CPU, it meets every deadline when the total load is 100% or less."
    ]
  },
  {
    "topicId": "m04-multiprocessor-scheduling",
    "intro": "Most computers today have several cores (a core is one processing unit inside the CPU, and each core can run one program at a time). With several cores, the operating system must decide two things: which program runs next, and on which core it runs.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a supermarket with four cash desks. Each desk has its own line. If one line becomes empty while another line is long, the free cashier calls people from the long line. And regular customers like to go back to the same cashier, because that cashier already knows them, so everything goes faster.",
          "A computer with four cores works the same way. It keeps all cores busy, and it tries to keep each program on the same core."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Usually each core has its own ready line. A new program goes to a core with little work. If a core becomes free, it takes work from a busy core. This is called load balancing.",
          "Moving a program has a cost. Each core has its own cache (small, fast memory) that holds the data of the programs it ran. If a program moves to another core, that core must load the data again, which takes time. So the operating system tries to keep a program on the same core. This is called processor affinity."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A computer has 4 cores and 8 programs. The operating system puts 2 programs in the line of each core.",
          "**After a while.** Both programs on core 3 finish, so core 3 has nothing to do. Core 1 still has 2 programs waiting. Core 3 takes one of them, and now all 4 cores are busy again.",
          "**The cost of moving.** The program that moved to core 3 is a little slow at first, because core 3’s cache does not have its data yet. That is why the operating system moves programs only when it is worth it."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** has one ready line for each core and balances the load between cores regularly. The command taskset lets you choose which cores a program may use. **Windows** also keeps a ready list for each core and gives each thread an “ideal” core that it prefers. In Task Manager, “Set affinity” lets you choose the cores for a program."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens Linux with 4 cores. Each core has its own ready line, and the 3D view shows each core with its own registers and timer. Press **Play** and watch the programs spread over the cores."
        ]
      }
    ],
    "summary": [
      "With several cores, each core has its own ready line. The operating system balances the work, but it tries to keep each program on the same core."
    ]
  },
  {
    "topicId": "m04-fair-share",
    "intro": "Fair-share scheduling gives each program a share of the CPU, for example 75% to one program and 25% to another, instead of always running the most important one first. Lottery scheduling is a simple way to do this, with tickets and random draws.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a raffle with 100 tickets. If you have 75 tickets and your friend has 25, you will win about 3 out of 4 draws. Your friend still wins sometimes, so your friend is never left out.",
          "Lottery scheduling uses this idea. A program with more tickets gets more CPU time, but every program with tickets gets some CPU time."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "Each program gets some tickets. At the start of every turn, the scheduler draws one ticket at random, and the program that owns it runs for that turn. Over many turns, each program gets CPU time in proportion to its tickets.",
          "Fair share can also work between people. If two people use the same computer, each person gets half of the CPU, no matter how many programs each person runs. Then each person’s half is shared between their own programs."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "**Lottery.** A has 75 tickets and B has 25, so there are 100 tickets. In each turn, A has a 75% chance and B has a 25% chance. In 40 turns, A will win about 40 × 0.75 = 30 turns, and B about 40 × 0.25 = 10 turns. Because the draws are random, the real numbers will be a little different each time.",
          "**Fair share between people.** User 1 runs 1 program and user 2 runs 9 programs. Each user gets 50% of the CPU. User 1’s one program gets the whole 50%. User 2’s 9 programs share their 50%, so each one gets about 50 ÷ 9 = 5.6%."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "**Linux** uses fair sharing for normal programs. Each program gets a share based on its nice value, and each step of nice changes the share by about 10%. Linux can also share the CPU between groups of programs, for example one group for each user. **Windows** can share the CPU fairly between the people who are logged in to the same server with Remote Desktop, and it can limit how much CPU a group of programs uses."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the lottery example with A (75 tickets) and B (25 tickets). On the right, a ticket wheel shows each program’s share. Press **Play** and watch A win about three of every four turns."
        ]
      }
    ],
    "summary": [
      "Fair-share scheduling gives each program a share of the CPU. With lottery tickets, more tickets mean more CPU time, but everyone gets some."
    ]
  },
]);
