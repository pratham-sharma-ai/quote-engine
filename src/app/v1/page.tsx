"use client";
import { useEffect, useState } from "react";
import { WorkspaceProvider, useWorkspace } from "@/lib/store";
import { TopBar } from "@/components/Shell";
import { Stage1Copilot } from "@/components/Stage1Copilot";
import { Stage2Vendors } from "@/components/Stage2Vendors";
import { Stage3Compare } from "@/components/Stage3Compare";

function RemoteToast() {
  const { remoteNote } = useWorkspace();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!remoteNote) return;
    setVisible(true);
    const t = setTimeout(() => setVisible(false), 6000);
    return () => clearTimeout(t);
  }, [remoteNote]);
  if (!visible || !remoteNote) return null;
  return (
    <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">
      Updated from <b>{remoteNote.by}</b>
    </div>
  );
}

function Workspace() {
  const { stage, ready } = useWorkspace();
  if (!ready) return null;
  return (
    <main className="mx-auto max-w-[1480px] px-6 pt-5">
      {(stage === 1 || stage === 0) && <Stage1Copilot />}
      {stage === 2 && <Stage2Vendors />}
      {stage >= 3 && <Stage3Compare />}
    </main>
  );
}

export default function Page() {
  return (
    <WorkspaceProvider>
      <div className="min-h-screen bg-white">
        <div className="sticky top-0 z-30 print:hidden">
          <TopBar />
        </div>
        <Workspace />
        <RemoteToast />
      </div>
    </WorkspaceProvider>
  );
}
