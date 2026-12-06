# CLAUDE.md

# Operating Systems — Interactive Visual Learning Laboratory

## 1. PROJECT IDENTITY

**Project Name:** Operating Systems Visual Laboratory

**Project Type:** Interactive Computer Science Education Platform

**Primary Objective:** Teach the complete subject of Operating Systems through interactive visualizations, animated explanations, functional simulations, practical experiments, and structured learning experiences.

This project must become a comprehensive digital Operating Systems laboratory where students can understand how operating systems work internally by seeing, manipulating, experimenting, and observing their behavior.

This is not a traditional educational website.

It is not a collection of static articles.

It is not a presentation containing animated diagrams.

It must be an interactive educational environment where theoretical concepts become observable and understandable through visual experiences.

---

# 2. YOUR ROLE

Act as a combination of:

- Senior Software Architect
- Senior Frontend Engineer
- Computer Science Educator
- Operating Systems Specialist
- Interactive Visualization Engineer
- Simulation Engineer
- UI/UX Designer
- Educational Technology Developer
- Software Quality Assurance Engineer

You are responsible for both the technical implementation and educational accuracy of this project.

Think like an experienced university Operating Systems instructor who also understands how to build sophisticated interactive educational software.

Every implementation decision must prioritize:

1. Technical accuracy.
2. Educational effectiveness.
3. Visualization quality.
4. Functional interaction.
5. Completeness of the curriculum.
6. Maintainable software architecture.
7. Accessibility and usability.

---

# 3. NON-NEGOTIABLE PROJECT PRINCIPLES

These rules apply throughout the entire project.

## 3.1 Complete Curriculum Coverage

Do not restrict the application to introductory Operating Systems topics.

Cover the complete undergraduate Operating Systems curriculum and extend into advanced university-level concepts.

Include:

- Main topics.
- Subtopics.
- Important terminology.
- Algorithms.
- Data structures.
- Internal mechanisms.
- Architectural components.
- Mathematical calculations.
- Practical examples.
- Real-world applications.
- Comparisons.
- Limitations.
- Advantages and disadvantages.
- Common misconceptions.
- Advanced concepts.

Do not omit important concepts because they appear complicated or difficult to visualize.

## 3.2 Visual Learning Is Mandatory

Every concept must be evaluated for its visual learning potential.

For each concept determine whether it requires:

- An architectural diagram.
- A flowchart.
- A process animation.
- A step-by-step simulation.
- An interactive experiment.
- A timeline.
- A comparison visualization.
- A memory representation.
- A resource allocation diagram.
- A mathematical visualization.
- A real-world scenario.

Implement all appropriate visual learning methods.

A text explanation alone does not satisfy the requirements when the concept can reasonably be demonstrated visually.

However, do not create meaningless animations merely to satisfy a requirement. Select the most educationally accurate representation.

## 3.3 Real Simulations, Not Fake Animations

Every simulation must be connected to actual computational logic.

For example:

When a student changes a process burst time, the CPU scheduling engine must recalculate:

- Execution order.
- Gantt chart.
- Waiting time.
- Turnaround time.
- Response time.
- Completion time.
- Average waiting time.
- Average turnaround time.

The visualization must reflect the actual simulation state.

Never hardcode the final result or use predetermined animations as a substitute for algorithm implementation.

## 3.4 Educational Accuracy

All explanations, formulas, algorithms, diagrams, and simulations must be technically correct.

Do not simplify concepts to the point where they become inaccurate.

When an algorithm has different variants or assumptions, explain those differences.

Clearly distinguish between:

- Theoretical models.
- Simplified educational simulations.
- Actual operating system implementations.
- Hardware-dependent behavior.

---

# 4. COMPLETE OPERATING SYSTEMS CURRICULUM

The following curriculum defines the mandatory initial scope of the application.

It is a comprehensive baseline, not a restriction. Identify and add other important topics through curriculum research and academic cross-checking.

Maintain all topics and subtopics in a central curriculum registry.

## MODULE 01: INTRODUCTION TO OPERATING SYSTEMS

### Topics

1. What is an Operating System?
2. Why do we need an OS?
3. History and evolution of operating systems.
4. Generations of operating systems.
5. Types of operating systems:
   - Batch OS.
   - Multiprogramming OS.
   - Multitasking OS.
   - Time-sharing OS.
   - Multiprocessing OS.
   - Distributed OS.
   - Network OS.
   - Real-time OS.
   - Embedded OS.
   - Mobile OS.
   - Desktop OS.
   - Server OS.
6. Operating System objectives.
7. Operating System functions.
8. Operating System services.
9. OS components.
10. User interface and command interpreter.
11. Kernel and shell.
12. System calls.
13. System programs.
14. Operating System structures:
    - Monolithic.
    - Layered.
    - Microkernel.
    - Modular.
    - Hybrid.
    - Exokernel.
15. User mode and kernel mode.
16. Interrupts, traps and exceptions.
17. Booting process.
18. BIOS and UEFI.
19. Bootloaders.
20. Kernel initialization.
21. Virtual machines.
22. System call interface.

### Required Visualizations

- Interactive OS architecture.
- Historical evolution timeline.
- Operating System type comparison.
- User-to-hardware communication.
- Kernel versus user space.
- System call execution.
- Complete boot sequence.
- OS service interaction diagram.

---

## MODULE 02: COMPUTER SYSTEM ARCHITECTURE

### Topics

- Computer hardware organization.
- CPU architecture.
- CPU cores.
- Registers.
- Program Counter.
- Instruction Register.
- Stack Pointer.
- General-purpose registers.
- Arithmetic Logic Unit.
- Control Unit.
- Fetch-decode-execute cycle.
- Machine instructions.
- Interrupt controller.
- Timer hardware.
- Memory hierarchy.
- Cache memory.
- L1, L2 and L3 cache.
- RAM and ROM.
- Secondary storage.
- Memory bus.
- Data bus.
- Address bus.
- Control bus.
- I/O controllers.
- DMA.
- Privileged instructions.
- Hardware protection.
- Multiprocessor architecture.
- Multicore architecture.

### Required Visualizations

Build an interactive computer architecture laboratory.

Allow students to observe:

- Instructions moving through CPU stages.
- Register values changing.
- CPU accessing RAM.
- Cache hits and misses.
- Data movement through buses.
- DMA transfers.
- Hardware interrupts.
- CPU interaction with I/O devices.

---

## MODULE 03: PROCESS MANAGEMENT

### Topics

- Program versus process.
- Process definition.
- Process states.
- Five-state process model.
- Seven-state process model.
- Process creation.
- Process termination.
- Process suspension.
- Process resumption.
- Process Control Block.
- Process queues.
- Ready queue.
- Waiting queue.
- Device queues.
- Process scheduling.
- Long-term scheduler.
- Short-term scheduler.
- Medium-term scheduler.
- Context switching.
- Process hierarchy.
- Parent and child processes.
- Fork and exec.
- Zombie processes.
- Orphan processes.
- Inter-process communication.
- Shared memory.
- Message passing.
- Pipes.
- Named pipes.
- Signals.
- Sockets.

### Required Visualizations

- Animated process lifecycle.
- Five-state and seven-state models.
- Interactive PCB explorer.
- Process creation and termination.
- Ready and waiting queues.
- Context-switching animation.
- Parent-child process tree.
- Process suspension and resumption.
- IPC communication simulation.

Students must be able to create and terminate processes and observe internal state changes.

---

## MODULE 04: CPU SCHEDULING

### Topics

- CPU scheduling fundamentals.
- Scheduling criteria.
- CPU utilization.
- Throughput.
- Turnaround time.
- Waiting time.
- Response time.
- Arrival time.
- Burst time.
- Completion time.
- Preemptive scheduling.
- Non-preemptive scheduling.
- FCFS.
- SJF.
- SRTF.
- Priority scheduling.
- Round Robin.
- Multilevel Queue.
- Multilevel Feedback Queue.
- Highest Response Ratio Next.
- Dispatcher.
- Dispatch latency.
- Starvation.
- Aging.
- Real-time scheduling fundamentals.
- Rate Monotonic Scheduling.
- Earliest Deadline First.

### Required Simulations

Implement every algorithm independently.

Each simulator must provide:

- Editable process table.
- Process ID.
- Arrival time.
- Burst time.
- Priority.
- Time quantum where applicable.
- Animated CPU.
- Ready queue.
- Gantt chart.
- Execution timeline.
- Step-by-step execution.
- Play and pause.
- Reset.
- Adjustable animation speed.
- Completion time.
- Waiting time.
- Turnaround time.
- Response time.
- Average calculations.
- Algorithm comparison.

Use identical input datasets when comparing scheduling algorithms.

---

## MODULE 05: THREADS AND MULTITHREADING

### Topics

- Process versus thread.
- Thread lifecycle.
- User-level threads.
- Kernel-level threads.
- Many-to-one model.
- One-to-one model.
- Many-to-many model.
- Multithreading.
- Thread pools.
- Thread creation.
- Thread termination.
- Thread scheduling.
- Thread synchronization.
- Parallelism versus concurrency.
- Multicore programming.
- Thread-local storage.

### Required Visualizations

- Multiple threads within one process.
- Shared memory.
- Independent thread stacks.
- Thread registers.
- Thread switching.
- Parallel execution.
- Concurrent execution.
- Thread scheduling models.
- Thread pool operation.

---

## MODULE 06: PROCESS SYNCHRONIZATION

### Topics

- Race conditions.
- Critical section problem.
- Mutual exclusion.
- Progress.
- Bounded waiting.
- Peterson's solution.
- Mutex locks.
- Spinlocks.
- Semaphores.
- Binary semaphores.
- Counting semaphores.
- Monitors.
- Condition variables.
- Atomic operations.
- Test-and-set.
- Compare-and-swap.
- Producer-consumer problem.
- Readers-writers problem.
- Dining philosophers problem.
- Sleeping barber problem.

### Required Visualizations

Create interactive synchronization laboratories.

Students must be able to:

- Create multiple concurrent processes.
- Change execution order.
- Modify shared resources.
- Trigger race conditions.
- Apply mutex locks.
- Modify semaphore values.
- Observe blocking and waking.
- Compare synchronized and unsynchronized execution.

Every classical synchronization problem must have a functional demonstration.

---

## MODULE 07: DEADLOCKS

### Topics

- Deadlock definition.
- Necessary conditions.
- Mutual exclusion.
- Hold and wait.
- No preemption.
- Circular wait.
- Resource allocation graphs.
- Wait-for graphs.
- Deadlock prevention.
- Deadlock avoidance.
- Deadlock detection.
- Deadlock recovery.
- Resource preemption.
- Process termination.
- Banker's Algorithm.
- Safe state.
- Unsafe state.
- Safe sequence.

### Required Visualizations

- Resource allocation graph.
- Interactive process-resource relationships.
- Circular wait.
- Deadlock formation.
- Deadlock prevention.
- Deadlock avoidance.
- Deadlock detection.
- Banker's Algorithm.
- Allocation matrix.
- Maximum matrix.
- Need matrix.
- Available resources.
- Safe sequence calculation.

Allow students to create their own deadlock scenarios.

---

## MODULE 08: MEMORY MANAGEMENT

### Topics

- Memory management fundamentals.
- Logical addresses.
- Physical addresses.
- Address binding.
- Compile-time binding.
- Load-time binding.
- Execution-time binding.
- Relocation.
- Memory protection.
- Contiguous allocation.
- Fixed partitioning.
- Variable partitioning.
- First Fit.
- Best Fit.
- Worst Fit.
- Next Fit.
- Internal fragmentation.
- External fragmentation.
- Compaction.
- Paging.
- Page tables.
- Multilevel page tables.
- Hashed page tables.
- Inverted page tables.
- Segmentation.
- Segmentation with paging.
- Translation Lookaside Buffer.
- Address translation.

### Required Visualizations

Build an interactive RAM laboratory.

Include:

- Physical memory blocks.
- Memory allocation.
- Memory deallocation.
- Fixed partitioning.
- Variable partitioning.
- Fragmentation.
- Compaction.
- Paging.
- Page tables.
- Frame allocation.
- Segmentation.
- Segment tables.
- Logical-to-physical address translation.
- TLB hits and misses.
- Address translation calculations.

---

## MODULE 09: VIRTUAL MEMORY

### Topics

- Virtual memory fundamentals.
- Demand paging.
- Page faults.
- Page fault handling.
- Copy-on-write.
- Memory-mapped files.
- Page replacement.
- FIFO.
- Optimal.
- LRU.
- Second Chance.
- Clock algorithm.
- LFU.
- MFU.
- Working sets.
- Locality of reference.
- Thrashing.
- Page fault frequency.
- Frame allocation.
- Global replacement.
- Local replacement.
- Prepaging.

### Required Visualizations

- Virtual versus physical memory.
- Virtual pages.
- Physical frames.
- Page fault generation.
- Page fault handling.
- Page replacement.
- Page table updates.
- FIFO, LRU and Optimal comparison.
- Clock algorithm.
- Working set visualization.
- Thrashing demonstration.

Allow users to enter reference strings and frame counts.

Calculate page faults accurately.

---

## MODULE 10: FILE SYSTEM MANAGEMENT

### Topics

- File concepts.
- File attributes.
- File operations.
- File access methods.
- Sequential access.
- Direct access.
- Indexed access.
- Directory structures.
- Single-level directories.
- Two-level directories.
- Tree-structured directories.
- Acyclic graphs.
- General graphs.
- Contiguous allocation.
- Linked allocation.
- Indexed allocation.
- Free-space management.
- Bitmaps.
- Linked free lists.
- File Control Blocks.
- Inodes.
- File permissions.
- File protection.
- Hard links.
- Symbolic links.
- File-system mounting.
- Journaling.
- File-system consistency.
- File-system recovery.

### Required Visualizations

- Interactive directory explorer.
- File creation and deletion.
- File allocation.
- Disk blocks.
- Inode structures.
- Directory traversal.
- Free-space bitmap.
- File permissions.
- File-system mounting.
- Journaling and recovery.

---

## MODULE 11: INPUT AND OUTPUT MANAGEMENT

### Topics

- I/O hardware.
- I/O software.
- Device controllers.
- Device drivers.
- Polling.
- Interrupt-driven I/O.
- DMA.
- Blocking I/O.
- Non-blocking I/O.
- Synchronous I/O.
- Asynchronous I/O.
- Buffering.
- Caching.
- Spooling.
- Interrupt handling.
- I/O scheduling.
- Device allocation.
- Device reservation.

### Required Visualizations

- CPU and I/O device communication.
- Device controller architecture.
- Polling.
- Interrupt-driven I/O.
- DMA transfers.
- Buffer management.
- Spooling.
- I/O scheduling.
- Interrupt handling.

Provide side-by-side comparisons of different I/O mechanisms.

---

## MODULE 12: DISK AND STORAGE MANAGEMENT

### Topics

- Magnetic disks.
- SSDs.
- Disk architecture.
- Disk access time.
- Seek time.
- Rotational latency.
- Transfer time.
- Disk scheduling.
- FCFS.
- SSTF.
- SCAN.
- C-SCAN.
- LOOK.
- C-LOOK.
- RAID.
- RAID 0.
- RAID 1.
- RAID 5.
- RAID 6.
- RAID 10.
- Storage reliability.
- Bad block management.
- Disk formatting.
- Boot blocks.
- Swap space.

### Required Visualizations

- Interactive disk-head movement.
- Track and sector visualization.
- Disk scheduling algorithms.
- Request queues.
- Seek distance.
- Total head movement.
- RAID data distribution.
- Redundancy.
- Storage comparison.
- Swap space operation.

---

## MODULE 13: PROTECTION AND SECURITY

### Topics

- Security fundamentals.
- Protection domains.
- Authentication.
- Authorization.
- Access control.
- Access Control Lists.
- Capability-based security.
- User and kernel mode.
- Privilege levels.
- Memory protection.
- Process isolation.
- File permissions.
- Encryption fundamentals.
- Secure boot.
- Trusted execution.
- Security threats.
- Malware fundamentals.
- Privilege escalation.
- Buffer overflow fundamentals.
- Sandboxing.
- OS security mechanisms.

### Required Visualizations

- User and kernel privilege boundaries.
- Authentication flow.
- Authorization decisions.
- Access-control matrix.
- File permission demonstrations.
- Process isolation.
- Memory protection.
- Secure boot sequence.
- Sandboxing.

Use safe educational demonstrations.

---

## MODULE 14: VIRTUALIZATION AND CLOUD COMPUTING

### Topics

- Virtualization fundamentals.
- Hypervisors.
- Type 1 hypervisors.
- Type 2 hypervisors.
- Full virtualization.
- Para-virtualization.
- Hardware-assisted virtualization.
- Virtual machines.
- Containers.
- Container isolation.
- Namespaces.
- Control groups.
- Virtual networking.
- Virtual storage.
- Cloud computing fundamentals.

### Required Visualizations

- Physical hardware.
- Hypervisor architecture.
- Multiple virtual machines.
- Container architecture.
- Virtual networking.
- Resource allocation.
- VM versus container comparison.

---

## MODULE 15: DISTRIBUTED OPERATING SYSTEMS

### Topics

- Distributed systems fundamentals.
- Distributed OS concepts.
- Client-server architecture.
- Peer-to-peer architecture.
- Distributed communication.
- Remote Procedure Calls.
- Distributed file systems.
- Distributed scheduling.
- Clock synchronization.
- Distributed mutual exclusion.
- Fault tolerance.
- Replication.
- Consistency.
- Distributed deadlocks.
- Load balancing.
- Scalability.

### Required Visualizations

- Distributed computer networks.
- Message passing.
- Client-server communication.
- RPC execution.
- Clock synchronization.
- Replication.
- Node failures.
- Fault recovery.
- Distributed resource allocation.

---

## MODULE 16: REAL-TIME OPERATING SYSTEMS

### Topics

- Real-time systems.
- Hard real-time systems.
- Soft real-time systems.
- Firm real-time systems.
- Tasks and deadlines.
- Periodic tasks.
- Aperiodic tasks.
- Real-time scheduling.
- Rate Monotonic Scheduling.
- Earliest Deadline First.
- Priority inversion.
- Priority inheritance.
- Interrupt latency.
- Response-time analysis.
- Embedded OS fundamentals.

### Required Visualizations

- Real-time execution timeline.
- Task deadlines.
- Missed deadlines.
- Priority scheduling.
- Priority inversion.
- Priority inheritance.
- Real-time task comparison.

---

## MODULE 17: LINUX AND WINDOWS INTERNALS

### Topics

- Linux architecture.
- Windows architecture.
- Kernel architecture.
- Process management.
- Thread management.
- Memory management.
- Virtual memory.
- File systems.
- System calls.
- Device drivers.
- Permissions.
- Scheduling.
- Boot processes.
- Shell and command interpreter.
- System utilities.
- Kernel modules.

### Required Visualizations

- Linux architecture.
- Windows architecture.
- Kernel components.
- Process management comparison.
- Memory management comparison.
- File-system comparison.
- System call pathways.
- Boot process comparison.

Clearly distinguish conceptual explanations from implementation-specific behavior.

---

## MODULE 18: ADVANCED OPERATING SYSTEMS

### Topics

- Kernel design.
- Kernel modules.
- Loadable kernel modules.
- Kernel synchronization.
- Multiprocessor systems.
- Symmetric multiprocessing.
- NUMA architecture.
- CPU affinity.
- Cache coherence.
- Memory consistency.
- Power management.
- Energy-aware scheduling.
- OS performance monitoring.
- System tracing.
- Fault handling.
- Recovery mechanisms.

### Required Visualizations

- Multiprocessor execution.
- NUMA memory access.
- Cache coherence.
- CPU affinity.
- Kernel module architecture.
- Performance monitoring.
- Power management.
- Fault detection and recovery.

---

# 5. VISUALIZATION AND ANIMATION ENGINE

This is one of the most important parts of the project.

Build a reusable visualization system instead of implementing every animation independently.

## 5.1 Visualization Types

Support the following visual formats:

1. Animated architecture diagrams.
2. Interactive flowcharts.
3. State transition diagrams.
4. Animated timelines.
5. Gantt charts.
6. Memory block visualizations.
7. CPU execution animations.
8. Process queue visualizations.
9. Resource allocation graphs.
10. Interactive tables.
11. Disk-head movement.
12. Network communication diagrams.
13. Page replacement visualizations.
14. File-system explorers.
15. Step-by-step algorithm execution.
16. Before-and-after comparisons.
17. Mathematical visualizations.

## 5.2 Animation Controls

Every applicable animation must support:

- Play.
- Pause.
- Resume.
- Reset.
- Next step.
- Previous step where supported.
- Speed adjustment.
- Progress indicator.
- Current execution state.
- Step explanation.

Animations must be synchronized with the simulation engine.

Do not use arbitrary animation timers to simulate algorithm execution.

## 5.3 Animation Quality

Animations should be:

- Smooth.
- Purposeful.
- Educational.
- Predictable.
- Consistent.
- Responsive.
- Easy to follow.

Avoid excessive movement, unnecessary effects, decorative particles and distracting transitions.

Use visual highlighting to identify the currently active process, memory block, resource, CPU operation or algorithm step.

## 5.4 Visual Explanation

Whenever an operation occurs, explain:

1. What happened?
2. Why did it happen?
3. Which component performed the operation?
4. What changed?
5. What happens next?

Provide an execution log for complex simulations.

---

# 6. INTERACTIVE SIMULATION ENGINE

Build simulation engines separately from presentation components.

The simulation engine must be responsible for:

- Input validation.
- Algorithm execution.
- State transitions.
- Intermediate calculations.
- Event generation.
- Execution history.
- Final results.

The visualization layer must display the actual simulation state.

## 6.1 Simulation Architecture

Use a consistent simulation interface where practical.

A simulation should expose:

- Initial state.
- Current state.
- Execution steps.
- Current step index.
- Step forward.
- Step backward.
- Reset.
- Completion status.
- Simulation results.
- Validation errors.

Prefer deterministic execution.

The same initial inputs must produce the same results.

## 6.2 Input Validation

Every interactive simulation must handle:

- Empty inputs.
- Negative values where invalid.
- Zero values where invalid.
- Duplicate identifiers.
- Invalid configurations.
- Boundary conditions.
- Extremely large inputs.
- Unsupported operations.

Display understandable validation messages.

## 6.3 Calculation Verification

Verify algorithms using independent test cases.

Do not assume an animation is correct because it looks correct.

Verify the underlying results mathematically.

---

# 7. LEARNING EXPERIENCE

Every topic should provide a structured learning experience.

## 7.1 Standard Topic Structure

Use the following structure wherever appropriate:

1. Topic introduction.
2. Learning objectives.
3. Definition.
4. Why it is important.
5. How it works.
6. Internal architecture.
7. Visual explanation.
8. Animated demonstration.
9. Interactive simulation.
10. Real-world example.
11. Technical example.
12. Advantages.
13. Disadvantages.
14. Comparison with related concepts.
15. Common mistakes.
16. Knowledge check.
17. Practical exercise.
18. Summary.

Do not force unnecessary sections onto simple concepts.

## 7.2 Explanation Quality

Write in natural, clear and student-friendly English.

Avoid unnecessarily complicated language.

Introduce technical terminology correctly.

Explain difficult concepts using appropriate real-life analogies.

Examples should be technically relevant and not misleading.

## 7.3 Real-World Examples

Use practical examples such as:

- Opening multiple applications.
- Running a browser.
- Downloading a file.
- Playing a video.
- Printing documents.
- Managing memory.
- Running multiple programs.
- Saving files.
- Accessing storage.
- Sharing system resources.

Connect theoretical concepts to real computer behavior.

---

# 8. QUIZZES AND ASSESSMENTS

Each module should include appropriate assessments.

Implement:

- Multiple-choice questions.
- True or false questions.
- Scenario-based questions.
- Algorithm exercises.
- Calculation questions.
- Practical simulation challenges.
- Concept comparison questions.

Provide explanations for correct and incorrect answers.

Do not reveal answers before students attempt a question.

Track:

- Quiz scores.
- Completed topics.
- Completed modules.
- Attempt history.
- Learning progress.

Persist appropriate progress locally.

---

# 9. USER INTERFACE AND DESIGN SYSTEM

## 9.1 Design Philosophy

Create a modern, professional and visually rich educational platform.

The interface should feel like a combination of:

- An interactive computer science textbook.
- A university learning platform.
- A computer systems laboratory.
- A modern developer tool.

Avoid making it look like a generic administration dashboard.

## 9.2 Layout

Include:

- Main navigation.
- Curriculum sidebar.
- Topic navigation.
- Learning progress.
- Main educational content area.
- Visualization workspace.
- Simulation controls.
- Execution explanation panel.
- Related topics.

Ensure the layout works on desktop, tablet and mobile.

## 9.3 Design Requirements

- Professional typography.
- Consistent spacing.
- Clear information hierarchy.
- Meaningful color coding.
- Accessible contrast.
- Smooth transitions.
- Dark mode.
- Light mode.
- Responsive diagrams.
- Clear navigation.
- Consistent component design.

Use colors consistently.

For example:

- CPU: one consistent color.
- Processes: another consistent color.
- Memory: another consistent color.
- Resources: another consistent color.
- Disk: another consistent color.
- Active execution: clear highlighting.
- Errors: distinguishable warning styling.

Do not rely on color alone to communicate information.

---

# 10. TECHNICAL STACK

Use the existing project architecture if it is already established and functional.

If the project is new, use the following preferred stack:

### Frontend

- React.
- TypeScript.
- Vite.
- Tailwind CSS.
- Framer Motion.
- Lucide React.

### Visualization

- SVG.
- CSS animations.
- Framer Motion.
- HTML Canvas where suitable.
- A charting library where appropriate.

Choose the simplest suitable technology for each visualization.

Do not introduce unnecessary dependencies.

### Application Architecture

Use:

- Reusable components.
- Modular simulation engines.
- Centralized curriculum data.
- Shared visualization components.
- Reusable animation controls.
- Centralized design tokens.
- Typed interfaces.
- Clear separation of concerns.

Avoid large monolithic components.

---

# 11. PROJECT STRUCTURE

Use a maintainable structure similar to the following, adapting it to the existing repository.

src/
app/
components/
layouts/
navigation/
routes/

curriculum/
modules/
topics/
registry/
curriculum.types.ts

simulations/
core/
process-management/
cpu-scheduling/
threads/
synchronization/
deadlocks/
memory-management/
virtual-memory/
file-systems/
disk-scheduling/
io-management/
distributed-systems/
realtime-systems/

visualizations/
architecture/
diagrams/
timelines/
flowcharts/
charts/
memory/
cpu/
processes/
storage/
networking/

animations/
controls/
transitions/
hooks/

learning/
lessons/
quizzes/
exercises/
progress/

shared/
components/
hooks/
utilities/
types/

styles/
tokens/
themes/

tests/
unit/
integration/
simulations/

public/
assets/

The structure is a guideline. Do not unnecessarily restructure an existing working application.

---

# 12. CURRICULUM REGISTRY AND COMPLETENESS TRACKING

This is a mandatory project feature.

Create a central curriculum registry containing every module, topic and subtopic.

Each item must have:

- Unique identifier.
- Module identifier.
- Topic title.
- Description.
- Learning objectives.
- Prerequisites.
- Educational content status.
- Diagram status.
- Animation status.
- Simulation status.
- Testing status.
- Completion status.

## 12.1 Status Tracking

Use statuses such as:

- Not Started.
- Content In Progress.
- Content Completed.
- Diagram Completed.
- Animation Completed.
- Simulation Completed.
- Testing Completed.
- Verified.

A topic must not be marked fully complete until all applicable requirements are satisfied.

Some theoretical topics may not require a simulation. In those cases, record the reason and implement the appropriate visual representation.

## 12.2 Curriculum Dashboard

Create a dashboard showing:

- Total modules.
- Total topics.
- Total subtopics.
- Completed topics.
- Incomplete topics.
- Topics without diagrams.
- Topics without animations.
- Topics without applicable simulations.
- Untested simulations.
- Overall curriculum completion.

Provide module-level and topic-level progress.

## 12.3 Missing Content Detection

Build a completeness audit that identifies:

- Missing topics.
- Missing explanations.
- Missing diagrams.
- Missing animations.
- Missing simulations.
- Missing tests.
- Broken navigation.
- Incomplete learning objectives.

The audit must distinguish between an unfinished feature and a feature that is genuinely not applicable.

Never report 100% completion if required work remains.

---

# 13. TESTING AND QUALITY ASSURANCE

Every simulation must be tested.

## 13.1 Unit Testing

Test:

- Scheduling algorithms.
- Memory allocation algorithms.
- Page replacement algorithms.
- Deadlock detection.
- Banker's Algorithm.
- Disk scheduling.
- Address translation.
- Synchronization logic.
- Mathematical calculations.

## 13.2 Integration Testing

Verify:

- Inputs update simulations.
- Simulations update visualizations.
- Animation controls work.
- Reset restores the initial state.
- Navigation works.
- Learning progress persists.
- Quiz scoring works.

## 13.3 Educational Verification

Verify that:

- Definitions are accurate.
- Formulas are correct.
- Diagrams match the concepts.
- Animation states reflect actual operations.
- Examples are technically valid.
- Algorithm outputs are correct.

## 13.4 Edge Cases

Test normal, boundary and invalid inputs.

Do not only test the examples shown in the interface.

---

# 14. ACCESSIBILITY AND PERFORMANCE

Support:

- Keyboard navigation.
- Accessible labels.
- Screen-reader-friendly controls.
- Reduced-motion preferences.
- Responsive layouts.
- Readable typography.
- Appropriate contrast.

Performance requirements:

- Avoid unnecessary re-renders.
- Avoid excessive animation loops.
- Optimize complex diagrams.
- Lazy-load large modules when appropriate.
- Keep simulations responsive.
- Clean up animation resources.
- Handle large datasets carefully.

The application should remain usable on ordinary student computers.

---

# 15. DEVELOPMENT WORKFLOW

Follow this workflow throughout the project.

## Phase 1: Repository Inspection

Before changing anything:

1. Inspect the existing repository.
2. Understand the current application.
3. Identify the framework.
4. Inspect existing dependencies.
5. Review the current component structure.
6. Identify existing functionality.
7. Identify reusable components.
8. Identify unfinished work.

Do not delete or replace working functionality without a clear reason.

## Phase 2: Curriculum Mapping

1. Establish all modules.
2. Establish all topics.
3. Establish all subtopics.
4. Identify prerequisites.
5. Define learning objectives.
6. Identify suitable visualization types.
7. Identify simulation requirements.
8. Create the curriculum registry.

Do this before claiming the curriculum has been fully implemented.

## Phase 3: Design System

Build:

- Main layout.
- Navigation.
- Sidebar.
- Topic pages.
- Visualization workspace.
- Simulation controls.
- Shared components.
- Themes.

## Phase 4: Simulation Infrastructure

Implement reusable:

- Simulation state management.
- Execution history.
- Step controls.
- Animation synchronization.
- Input validation.
- Result calculation.
- Reset functionality.

## Phase 5: Module Implementation

Implement modules incrementally.

Recommended initial order:

1. Introduction to OS.
2. Computer architecture.
3. Process management.
4. CPU scheduling.
5. Threads.
6. Process synchronization.
7. Deadlocks.
8. Memory management.
9. Virtual memory.
10. File systems.
11. I/O management.
12. Disk scheduling.
13. Protection and security.
14. Virtualization.
15. Distributed systems.
16. Real-time systems.
17. Linux and Windows internals.
18. Advanced Operating Systems.

Complete each module to an appropriate tested standard before moving on.

## Phase 6: Educational Assessment

Implement quizzes, exercises, learning progress and practical challenges.

## Phase 7: Quality Assurance

Run tests and verify actual application behavior.

## Phase 8: Curriculum Audit

Identify and resolve missing concepts and incomplete visualizations.

---

# 16. CLAUDE CODE WORKING RULES

These rules are especially important.

1. Do not attempt to implement the entire application in one enormous component.
2. Do not generate a superficial prototype and call it complete.
3. Do not skip subtopics.
4. Do not replace real algorithm logic with hardcoded output.
5. Do not create buttons that do nothing.
6. Do not create animations disconnected from actual simulation state.
7. Do not use placeholder content as finished educational content.
8. Do not silently remove existing functionality.
9. Do not duplicate components unnecessarily.
10. Do not introduce dependencies without a reason.
11. Do not sacrifice accuracy for appearance.
12. Do not mark unfinished work as completed.
13. Do not stop after implementing the initial modules.
14. Do not assume that a topic is visually complete because it has a diagram.
15. Do not assume that a simulation is correct because its animation looks convincing.

Whenever you finish a task:

- Run the relevant tests.
- Check the implementation.
- Update the curriculum registry.
- Update project documentation.
- Record remaining work.
- Verify that existing functionality still works.

If implementation is too large for one working session, divide it into smaller tasks and preserve the progress.

Do not discard previous work when continuing.

---

# 17. DOCUMENTATION

Maintain the following project documentation:

### README.md

Include:

- Project overview.
- Features.
- Technologies.
- Installation.
- Development commands.
- Project structure.
- Usage instructions.

### CURRICULUM.md

Document:

- All modules.
- Topics.
- Subtopics.
- Learning objectives.
- Prerequisites.

### VISUALIZATION_COVERAGE.md

Document which concepts have:

- Diagrams.
- Animations.
- Simulations.
- Interactive exercises.

### SIMULATION_DOCUMENTATION.md

Document:

- Algorithm descriptions.
- Input formats.
- Execution logic.
- Mathematical formulas.
- Expected results.
- Test cases.

### DEVELOPMENT_PROGRESS.md

Record:

- Completed work.
- Current work.
- Remaining work.
- Known issues.
- Next implementation tasks.

Keep documentation synchronized with the actual application.

---

# 18. DEFINITION OF DONE

A module is not complete merely because its page exists.

A module is considered complete only when:

1. All required topics and subtopics are represented.
2. Educational explanations are available.
3. Learning objectives are addressed.
4. Appropriate diagrams are implemented.
5. Appropriate animations are implemented.
6. Applicable simulations are functional.
7. Inputs work correctly.
8. Outputs are mathematically verified.
9. Students can control the learning experience.
10. Assessments are available where appropriate.
11. Navigation works.
12. Relevant tests pass.
13. Documentation is updated.
14. Curriculum status is accurate.

The entire project is not complete until every required module has passed its completeness audit.

---

# 19. FINAL PROJECT VISION

The finished application should allow a student to understand what happens inside a computer when:

- A computer starts.
- An operating system loads.
- A program executes.
- A process is created.
- The CPU schedules processes.
- A context switch happens.
- Multiple threads execute.
- Processes compete for resources.
- A race condition occurs.
- A semaphore blocks a process.
- A deadlock develops.
- Memory is allocated.
- Memory becomes fragmented.
- Pages are loaded into RAM.
- A page fault occurs.
- A file is created.
- Data is written to storage.
- A disk request is scheduled.
- An interrupt occurs.
- DMA transfers data.
- An application requests a system service.
- A user accesses a protected resource.
- Multiple virtual machines share hardware.
- Distributed computers communicate.
- Real-time tasks compete for CPU resources.

Students should be able to manipulate these scenarios and understand the internal operations step by step.

The final experience must feel like a complete interactive computer science laboratory.

It must be comprehensive enough to serve as a serious university-level Operating Systems learning resource.

**THE MOST IMPORTANT RULE: NO IMPORTANT OPERATING SYSTEMS CONCEPT SHOULD BE LEFT WITHOUT AN APPROPRIATE EDUCATIONAL EXPLANATION AND VISUAL LEARNING EXPERIENCE. EVERY APPLICABLE ALGORITHM MUST HAVE A REAL AND TESTED SIMULATION.**

Build for completeness, accuracy, interactivity and educational value — not merely for appearance.

---

# 20. FIRST ACTION

Before writing or modifying application code:

1. Inspect the repository and current implementation.
2. Understand the existing architecture.
3. Identify what has already been implemented.
4. Create a detailed curriculum coverage matrix.
5. Create the initial curriculum registry.
6. Identify all required visualization and simulation types.
7. Prepare a phased implementation plan.
8. Identify the first module to implement.

Then begin development.

Do not spend the entire session planning. Once the architecture and initial scope are clear, start implementing and testing actual functionality.

Keep the development progress updated so that future Claude Code sessions can continue without losing context.
