import { Suspense } from "react";
import { useLocation, useParams } from "react-router-dom";
import { useI18n } from "@/i18n/I18nProvider";
import { LoadingBlock } from "@/shared/components/LoadingBlock";
import { getLab } from "../labs";
import { NotFoundPage } from "./NotFoundPage";

/** Labs are full-window explorers; each draws its own header. */
export default function LabPage() {
  const { labId = "" } = useParams();
  const { search } = useLocation();
  const { t } = useI18n();
  const lab = getLab(labId);
  if (!lab) return <NotFoundPage message={t("common.notImplemented")} />;
  const Lab = lab.component;
  return (
    <Suspense fallback={<LoadingBlock />}>
      {/* A new query (another topic's deep link) starts the lab fresh in that mode. */}
      <Lab key={search} />
    </Suspense>
  );
}
