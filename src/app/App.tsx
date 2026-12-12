import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import { AppLayout } from "./layouts/AppLayout";
import { HomePage } from "./routes/HomePage";
import { ModulePage } from "./routes/ModulePage";
import { TopicPage } from "./routes/TopicPage";
import { NotFoundPage } from "./routes/NotFoundPage";
import { LoadingBlock } from "@/shared/components/LoadingBlock";
import { DedicationNote } from "@/shared/components/Dedication";

// Heavier pages are split into their own chunks.
const DashboardPage = lazy(() => import("./routes/DashboardPage"));
const LabPage = lazy(() => import("./routes/LabPage"));

export function App() {
  return (
    <>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<HomePage />} />
          <Route path="module/:moduleId" element={<ModulePage />} />
          <Route path="topic/:topicId" element={<TopicPage />} />
          <Route
            path="dashboard"
            element={
              <Suspense fallback={<LoadingBlock />}>
                <DashboardPage />
              </Suspense>
            }
          />
          <Route
            path="lab/:labId"
            element={
              <Suspense fallback={<LoadingBlock />}>
                <LabPage />
              </Suspense>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
      <DedicationNote />
    </>
  );
}
