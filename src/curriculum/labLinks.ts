/**
 * Where in its lab each topic is simulated: the query string that opens the right mode,
 * subtopic, algorithm or OS. A topic without an entry opens its lab at the start.
 */
const MEMORY: Record<string, string> = {
  // Module 8 — memory management
  "m08-fundamentals": "mode=basics&sub=hierarchy",
  "m08-logical-addresses": "mode=basics&sub=vmbasics",
  "m08-physical-addresses": "mode=translate",
  "m08-address-binding": "mode=binding&sub=binding",
  "m08-compile-time-binding": "mode=binding&sub=binding",
  "m08-load-time-binding": "mode=binding&sub=binding&step=4",
  "m08-execution-time-binding": "mode=binding&sub=binding&step=5",
  "m08-relocation": "mode=binding&sub=protection",
  "m08-protection": "mode=binding&sub=protection",
  "m08-contiguous": "mode=allocate",
  "m08-fixed-partitioning": "mode=allocate&part=fixed",
  "m08-variable-partitioning": "mode=allocate&part=variable",
  "m08-first-fit": "mode=allocate&fit=first",
  "m08-best-fit": "mode=allocate&fit=best",
  "m08-worst-fit": "mode=allocate&fit=worst",
  "m08-next-fit": "mode=allocate&fit=next",
  "m08-internal-fragmentation": "mode=allocate&part=fixed",
  "m08-external-fragmentation": "mode=allocate&set=fragmentation",
  "m08-compaction": "mode=allocate&set=fragmentation",
  "m08-paging": "mode=translate",
  "m08-page-tables": "mode=translate",
  "m08-multilevel-page-tables": "mode=ptables&sub=multilevel",
  "m08-hashed-page-tables": "mode=ptables&sub=hashed",
  "m08-inverted-page-tables": "mode=ptables&sub=inverted",
  "m08-segmentation": "mode=binding&sub=segmentation",
  "m08-segmentation-paging": "mode=binding&sub=segmentation",
  "m08-tlb": "mode=translate",
  "m08-address-translation": "mode=translate",
  "m08-swapping": "mode=binding&sub=swapping",
  "m08-buddy-slab": "mode=kalloc",
  // Module 9 — virtual memory
  "m09-fundamentals": "mode=basics&sub=vmbasics",
  "m09-demand-paging": "mode=translate",
  "m09-page-faults": "mode=translate&step=5",
  "m09-page-fault-handling": "mode=translate&step=5",
  "m09-copy-on-write": "mode=share",
  "m09-memory-mapped-files": "mode=share&step=12",
  "m09-page-replacement": "mode=replace&rc=linux",
  "m09-fifo": "mode=replace&rc=theory&algo=fifo",
  "m09-optimal": "mode=replace&rc=theory&algo=opt",
  "m09-lru": "mode=replace&rc=theory&algo=lru",
  "m09-second-chance": "mode=replace&rc=theory&algo=clock",
  "m09-clock": "mode=replace&rc=theory&algo=clock",
  "m09-lfu": "mode=replace&rc=theory&algo=lfu",
  "m09-mfu": "mode=replace&rc=theory&algo=mfu",
  "m09-beladys-anomaly":
    "mode=replace&rc=theory&algo=fifo&preset=belady&frames=4",
  "m09-working-sets": "mode=ws&sub=wset",
  "m09-locality": "mode=ws&sub=locality",
  "m09-thrashing": "mode=ws&sub=thrashing&n=8",
  "m09-pff": "mode=ws&sub=pff",
  "m09-frame-allocation": "mode=ws&sub=thrashing&policy=proportional",
  "m09-global-replacement": "mode=ws&sub=thrashing&policy=global",
  "m09-local-replacement": "mode=ws&sub=thrashing&policy=equal",
  "m09-prepaging": "mode=ws&sub=prepage",
};

export function labLink(labId: string, topicId: string): string {
  const q = MEMORY[topicId];
  return `/lab/${labId}${q ? `?${q}` : ""}`;
}
