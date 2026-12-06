/**
 * Example input in `perf sched script` format, written by hand to show the format and a
 * typical sequence (a shell starts make, which runs two compiler processes on 2 CPUs).
 * It is NOT a recording; replace it with your own trace (see the lab's "Edit" dialog).
 */
export const EXAMPLE_TRACE = `            bash  2101 [000]  5021.100000:       sched:sched_wakeup_new: comm=make pid=2140 prio=120 target_cpu=001
         swapper     0 [001]  5021.100050:       sched:sched_switch: prev_comm=swapper/1 prev_pid=0 prev_prio=120 prev_state=R ==> next_comm=make next_pid=2140 next_prio=120
            bash  2101 [000]  5021.100400:       sched:sched_switch: prev_comm=bash prev_pid=2101 prev_prio=120 prev_state=S ==> next_comm=swapper/0 next_pid=0 next_prio=120
            make  2140 [001]  5021.101200:       sched:sched_wakeup_new: comm=cc1 pid=2152 prio=120 target_cpu=000
         swapper     0 [000]  5021.101230:       sched:sched_switch: prev_comm=swapper/0 prev_pid=0 prev_prio=120 prev_state=R ==> next_comm=cc1 next_pid=2152 next_prio=120
            make  2140 [001]  5021.101900:       sched:sched_wakeup_new: comm=cc1 pid=2153 prio=120 target_cpu=001
            make  2140 [001]  5021.103900:       sched:sched_switch: prev_comm=make prev_pid=2140 prev_prio=120 prev_state=R ==> next_comm=cc1 next_pid=2153 next_prio=120
             cc1  2153 [001]  5021.104500:       sched:sched_wakeup: comm=kworker/1:2 pid=98 prio=120 target_cpu=001
             cc1  2153 [001]  5021.104520:       sched:sched_switch: prev_comm=cc1 prev_pid=2153 prev_prio=120 prev_state=R ==> next_comm=kworker/1:2 next_pid=98 next_prio=120
     kworker/1:2    98 [001]  5021.104600:       sched:sched_switch: prev_comm=kworker/1:2 prev_pid=98 prev_prio=120 prev_state=I ==> next_comm=cc1 next_pid=2153 next_prio=120
             cc1  2152 [000]  5021.105000:       sched:sched_migrate_task: comm=make pid=2140 prio=120 orig_cpu=1 dest_cpu=0
             cc1  2152 [000]  5021.106000:       sched:sched_switch: prev_comm=cc1 prev_pid=2152 prev_prio=120 prev_state=D ==> next_comm=make next_pid=2140 next_prio=120
             cc1  2153 [001]  5021.107480:       sched:sched_process_exit: comm=cc1 pid=2153 prio=120
             cc1  2153 [001]  5021.107500:       sched:sched_switch: prev_comm=cc1 prev_pid=2153 prev_prio=120 prev_state=X ==> next_comm=swapper/1 next_pid=0 next_prio=120
         swapper     0 [001]  5021.108200:       sched:sched_wakeup: comm=cc1 pid=2152 prio=120 target_cpu=001
         swapper     0 [001]  5021.108230:       sched:sched_switch: prev_comm=swapper/1 prev_pid=0 prev_prio=120 prev_state=R ==> next_comm=cc1 next_pid=2152 next_prio=120
            make  2140 [000]  5021.109000:       sched:sched_switch: prev_comm=make prev_pid=2140 prev_prio=120 prev_state=S ==> next_comm=swapper/0 next_pid=0 next_prio=120
             cc1  2152 [001]  5021.110780:       sched:sched_process_exit: comm=cc1 pid=2152 prio=120
             cc1  2152 [001]  5021.110800:       sched:sched_switch: prev_comm=cc1 prev_pid=2152 prev_prio=120 prev_state=X ==> next_comm=swapper/1 next_pid=0 next_prio=120
         swapper     0 [001]  5021.110900:       sched:sched_wakeup: comm=make pid=2140 prio=120 target_cpu=000
         swapper     0 [000]  5021.110930:       sched:sched_switch: prev_comm=swapper/0 prev_pid=0 prev_prio=120 prev_state=R ==> next_comm=make next_pid=2140 next_prio=120
            make  2140 [000]  5021.111580:       sched:sched_process_exit: comm=make pid=2140 prio=120
            make  2140 [000]  5021.111600:       sched:sched_wakeup: comm=bash pid=2101 prio=120 target_cpu=000
            make  2140 [000]  5021.111620:       sched:sched_switch: prev_comm=make prev_pid=2140 prev_prio=120 prev_state=X ==> next_comm=bash next_pid=2101 next_prio=120
            bash  2101 [000]  5021.112400:       sched:sched_switch: prev_comm=bash prev_pid=2101 prev_prio=120 prev_state=S ==> next_comm=swapper/0 next_pid=0 next_prio=120
`;
