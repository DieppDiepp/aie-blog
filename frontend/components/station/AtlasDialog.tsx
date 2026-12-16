"use client";
import dynamic from "next/dynamic";

const AtlasDialog = dynamic(() => import("./Atlas"), {
  ssr: false,
  loading: () => (
    <div className="st-atlas-pending" role="status">
      Đang mở bản đồ…
    </div>
  ),
});
export default AtlasDialog;
