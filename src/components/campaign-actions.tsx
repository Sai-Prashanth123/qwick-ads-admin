import { CalendarPlus, Copy, Film, FileChartColumn, Pause, Pencil, Play, QrCode, Share2, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { creativeId, fmt, newCampaign, hasTarget, statusOf, hasCode, UNITS, type Campaign } from "../lib/domain";
import { source } from "../lib/source";
import { useStore } from "../lib/store";
import { AdForm, CampaignForm, ExtendForm } from "./forms";
import { CampaignCodes } from "./qr";
import { ShareDialog } from "./share";
import type { MenuItem } from "./ui";

/** Everything that can be done to a campaign, shared by the list and its report. */
export function useCampaignActions(afterDelete?: () => void): { items(c: Campaign, inReport?: boolean): MenuItem[]; edit(c: Campaign): void; addAd(c: Campaign): void; codes(c: Campaign): void; share(c: Campaign): void; dialogs: ReactNode } {
  const { run, confirm } = useStore(), go = useNavigate();
  const [editing, setEditing] = useState<Campaign | null>(null), [extending, setExtending] = useState<Campaign | null>(null), [code, setCode] = useState<Campaign | null>(null), [adTo, setAdTo] = useState<Campaign | null>(null), [sharing, setSharing] = useState<Campaign | null>(null);
  const items = (c: Campaign, inReport?: boolean): MenuItem[] => {
    const ended = statusOf(c) === "Expired";
    return [
      ...(inReport ? [] : [{ label: "View report", icon: FileChartColumn, onClick: () => go(`/campaigns/${encodeURIComponent(c.id)}`) }, { label: "Edit", icon: Pencil, onClick: () => setEditing(c) }, { label: "Share report", icon: Share2, onClick: () => setSharing(c) }]),
      { label: "Add ad", icon: Film, onClick: () => setAdTo(c) },
      c.isActive
        ? { label: "Pause", icon: Pause, disabled: ended ? "Already ended" : null, onClick: () => void run(() => source.patchCampaign(c.id, { isActive: false }), "Campaign paused") }
        : { label: "Resume", icon: Play, disabled: ended ? "Extend it first" : null, onClick: () => void run(() => source.patchCampaign(c.id, { isActive: true }), "Campaign resumed") },
      { label: "Extend", icon: CalendarPlus, disabled: c.endDate ? null : "Has no end date", onClick: () => setExtending(c) },
      { label: "QR codes", icon: QrCode, onClick: () => setCode(c) },
      { label: "Duplicate", icon: Copy, onClick: async () => {
        if (!await confirm({ title: `Duplicate ${c.name}?`, action: "Duplicate campaign", body: `The copy uses the same ads, link, areas and ${c.durationValue} ${c.durationValue === 1 ? c.durationUnit.slice(0, -1) : c.durationUnit} duration. It starts paused with no plays, so you can check it before it runs.` })) return;
        const unit = UNITS.includes(c.durationUnit) ? c.durationUnit : "hours";
        const copy = { ...newCampaign({ name: `${c.name} copy`.slice(0, 80), videoUrls: c.videoUrls, adLinks: c.videoUrls.map((u) => c.adLinks[creativeId(u)] ?? ""), areaIds: c.areaIds, durationValue: c.durationValue, durationUnit: unit, target: hasTarget(c.targetViews) ? c.targetViews : null, link: c.checkoutUrl }), isActive: false };
        void run(() => source.addCampaign(copy), "Campaign duplicated, paused");
      } },
      { label: "Delete", icon: Trash2, danger: true, onClick: async () => {
        if (await confirm({ title: `Delete ${c.name}?`, action: "Delete campaign", danger: true, body: `Its record of ${fmt(c.totalViews)} plays is deleted. The client's report link${hasCode(c) ? " and the QR codes of its ads stop" : " stops"} working. This cannot be undone.` })
          && await run(() => source.deleteCampaign(c.id), "Campaign deleted")) afterDelete?.();
      } },
    ];
  };
  return { items, edit: setEditing, addAd: setAdTo, codes: setCode, share: setSharing, dialogs: <>{sharing && <ShareDialog campaign={sharing} onClose={() => setSharing(null)} />}{adTo && <AdForm campaign={adTo} onClose={() => setAdTo(null)} />}{editing && <CampaignForm campaign={editing} onClose={() => setEditing(null)} />}{extending && <ExtendForm campaign={extending} onClose={() => setExtending(null)} />}{code && <CampaignCodes campaign={code} onEdit={() => { setEditing(code); setCode(null); }} onClose={() => setCode(null)} />}</> };
}
