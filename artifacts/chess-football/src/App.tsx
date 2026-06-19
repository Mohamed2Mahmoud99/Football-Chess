import { useEffect, useRef } from "react";

const BASE = import.meta.env.BASE_URL;

export default function App() {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const handleResize = () => {
      if (iframeRef.current) {
        iframeRef.current.style.height = `${window.innerHeight}px`;
      }
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const gameSrc = `${BASE}game.html`.replace(/\/+/g, "/");

  return (
    <iframe
      ref={iframeRef}
      src={gameSrc}
      style={{
        width: "100%",
        height: "100vh",
        border: "none",
        display: "block",
        background: "#0a0a0a",
      }}
      title="Chess Football"
      allow="autoplay"
    />
  );
}
