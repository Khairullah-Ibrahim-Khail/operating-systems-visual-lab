import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { I18nProvider } from "@/i18n/I18nProvider";
import MemoryLab from "@/labs/memory/MemoryLab";

describe("Memory lab", () => {
  it("counts FIFO faults and walks a translation through a page fault", () => {
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={["/lab/memory?algo=fifo&step=21"]}>
          <MemoryLab />
        </MemoryRouter>
      </I18nProvider>,
    );
    expect(screen.getByText(/15 page faults/)).toBeTruthy(); // Silberschatz: FIFO, 3 frames → 15 faults
    fireEvent.change(screen.getByRole("combobox", { name: "Mode" }), {
      target: { value: "translate" },
    });
    expect(screen.getByText("$ cat /proc/4242/maps")).toBeTruthy();
    // access → L1 TLB miss → second-level TLB miss → walk (PML4 not present) → page fault
    for (let i = 0; i < 5; i++)
      fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect(
      screen.getByRole("heading", { name: "Page fault (major)" }),
    ).toBeTruthy();
    expect(screen.getByText(/exc_page_fault/)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Windows" }));
    expect(screen.getByText(/VMMap/)).toBeTruthy();
  });
  it("shows external fragmentation, then compaction", () => {
    render(
      <I18nProvider>
        <MemoryRouter
          initialEntries={[
            "/lab/memory?mode=allocate&set=fragmentation&step=9",
          ]}
        >
          <MemoryLab />
        </MemoryRouter>
      </I18nProvider>,
    );
    expect(screen.getByText(/external fragmentation/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect(screen.getByRole("heading", { name: "Compaction" })).toBeTruthy();
  });
});

describe("Memory lab: page replacement in real kernels", () => {
  it("Linux: kswapd gives a referenced page a second chance; Windows: a soft fault from the standby list", () => {
    render(
      <I18nProvider>
        <MemoryRouter
          initialEntries={["/lab/memory?mode=replace&rc=linux&step=16"]}
        >
          <MemoryLab />
        </MemoryRouter>
      </I18nProvider>,
    );
    expect(screen.getByRole("heading", { name: "Second chance" })).toBeTruthy();
    expect(screen.getByText(/Accessed bit is set/)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Windows" }));
    expect(screen.getAllByText(/working set/i).length).toBeGreaterThan(0);
  });
});

describe("Memory lab: working sets and thrashing", () => {
  it("runs several processes and shows the thrashing curve", () => {
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={["/lab/memory?mode=ws&n=8&step=60"]}>
          <MemoryLab />
        </MemoryRouter>
      </I18nProvider>,
    );
    expect(
      screen.getByText("CPU utilization vs. number of processes"),
    ).toBeTruthy();
    expect(screen.getAllByText("P8").length).toBeGreaterThan(0);
    fireEvent.click(
      screen.getByRole("button", { name: "Working-set model (Δ)" }),
    );
    expect(screen.getByText(/Window Δ/)).toBeTruthy();
  });
});
