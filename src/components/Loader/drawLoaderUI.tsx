export const drawLoaderUI = (canvas: HTMLCanvasElement, progress: number) => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const cx = w / 2;
    const cy = h / 2;

    // Clear canvas frame
    ctx.clearRect(0, 0, w, h);

    // --- LAYER 1: Deep Navy / Atmospheric Cyan Background ---
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.75);
    grad.addColorStop(0, "#09172a");   // Electric dark navy core
    grad.addColorStop(0.6, "#030814");  // Deep slate transition
    grad.addColorStop(1, "#010307");    // Border space void
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // --- LAYER 2: HUD Accents (Matches the Globe Showcase UI) ---
    ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
    ctx.lineWidth = 1;

    // --- LAYER 3: Staircase Blocks ---
    const totalSteps = 15;
    const blockSize = 18;
    const spacing = 8;

    const totalWidth = totalSteps * blockSize + (totalSteps - 1) * spacing;
    const startX = cx - totalWidth / 2 + blockSize / 2;
    const centerIndex = Math.floor(totalSteps / 2);

    for (let i = 0; i < totalSteps; i++) {
        const distFromCenter = Math.abs(i - centerIndex);
        const yOffset = distFromCenter * (blockSize - 2);

        const x = startX + i * (blockSize + spacing) - blockSize / 2;
        const y = cy + 30 - yOffset - blockSize / 2;

        const stepProgressThreshold = (i / (totalSteps - 1)) * 100;
        const isActive = progress >= stepProgressThreshold;

        // Apply Cyan/Sky Blue glow palette
        if (isActive) {
            ctx.fillStyle = "#38bdf8"; // Vibrant Sky Cyan
            ctx.shadowColor = "rgba(0, 212, 255, 0.85)"; // High-intensity cyan bloom
            ctx.shadowBlur = 18;
        } else {
            ctx.fillStyle = "rgba(255, 255, 255, 0.08)"; // Faded ghost block
            ctx.shadowColor = "transparent";
            ctx.shadowBlur = 0;
        }

        ctx.beginPath();
        ctx.roundRect(x, y, blockSize, blockSize, 4);
        ctx.fill();
    }

    // Reset bloom for clean typography
    ctx.shadowBlur = 0;

    // --- LAYER 4: Typography & Details ---

    // Clean percentage text
    ctx.fillStyle = "#f0f9ff";
    ctx.font = "600 38px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.letterSpacing = "2px";
    ctx.fillText(`${Math.floor(progress)}%`, cx, cy - 60);

    // Branding Title
    const text = "S P Y D E V";
    ctx.font = "800 13px Inter, system-ui, sans-serif";
    ctx.fillStyle = "rgba(224, 242, 254, 0.6)";
    ctx.letterSpacing = "6px";
    ctx.fillText(text, cx, cy + 80);

    // Cyan HUD baseline
    ctx.beginPath();
    ctx.moveTo(cx - 60, cy + 105);
    ctx.lineTo(cx + 60, cy + 105);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
    ctx.lineWidth = 1;
    ctx.stroke();
};