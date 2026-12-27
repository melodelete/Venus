(function (root) {
    function hasCollision(bird, pipe, canvasHeight) {
        if (bird.y - bird.radius < 0 || bird.y + bird.radius > canvasHeight) return true;

        const overlapsPipe = bird.x + bird.radius > pipe.x
            && bird.x - bird.radius < pipe.x + pipe.width;
        return overlapsPipe
            && (bird.y - bird.radius < pipe.gapTop || bird.y + bird.radius > pipe.gapBottom);
    }

    if (typeof module !== "undefined" && module.exports) {
        module.exports = { hasCollision };
    }
    if (!root.document) return;

    const file = root.document.getElementById("file");
    const audio = root.document.getElementById("audio");
    const gameCanvas = root.document.getElementById("game");
    const visualizer = root.document.getElementById("visualizer");
    const startButton = root.document.getElementById("start-game");
    const flapButton = root.document.getElementById("flap");
    const gameStatus = root.document.getElementById("game-status");
    const scoreLabel = root.document.getElementById("score");
    const coverStatus = root.document.getElementById("cover-status");
    const gameContext = gameCanvas.getContext("2d");
    const visualizerContext = visualizer.getContext("2d");
    const { createBeatDetector, getBassEnergy } = root.SongAnalysis;
    const gameWidth = gameCanvas.width;
    const gameHeight = gameCanvas.height;
    const bird = { x: 170, y: gameHeight / 2, radius: 14, velocity: 0 };
    const pipes = [];
    const pipeWidth = 58;
    const gapHeight = 150;
    const gravity = 850;
    const flapVelocity = -310;
    const scrollSpeed = 230;

    let audioContext;
    let analyzer;
    let frequencyData;
    let audioUrl;
    let fileSelection = 0;
    let state = "ready";
    let score = 0;
    let beatCount = 0;
    let beatDetector = createBeatDetector();
    let beatFlash = 0;
    let previousFrame = 0;
    let barColor = "white";

    function setStatus(message) {
        gameStatus.textContent = message;
    }

    function updateScore() {
        scoreLabel.textContent = `Score: ${score}`;
    }

    function resetGame() {
        state = "ready";
        startButton.disabled = false;
        startButton.textContent = "Start game";
        score = 0;
        beatCount = 0;
        beatDetector = createBeatDetector();
        pipes.length = 0;
        bird.y = gameHeight / 2;
        bird.velocity = 0;
        beatFlash = 0;
        updateScore();
        setStatus("Choose a song, then press Start game.");
        drawGame();
    }

    function connectAudio() {
        if (!audioContext) {
            audioContext = new AudioContext();
            const source = audioContext.createMediaElementSource(audio);
            analyzer = audioContext.createAnalyser();
            analyzer.fftSize = 1024;
            analyzer.smoothingTimeConstant = 0.45;
            source.connect(analyzer);
            analyzer.connect(audioContext.destination);
            frequencyData = new Uint8Array(analyzer.frequencyBinCount);
        }
        return audioContext.resume();
    }

    function flap() {
        if (state !== "playing") return;
        bird.velocity = flapVelocity;
    }

    function addPipe() {
        const margin = gapHeight / 2 + 22;
        const center = margin + Math.random() * (gameHeight - margin * 2);
        pipes.push({
            x: gameWidth + pipeWidth,
            width: pipeWidth,
            gapTop: center - gapHeight / 2,
            gapBottom: center + gapHeight / 2,
            passed: false
        });
    }

    function updateGame(deltaSeconds, now) {
        if (state !== "playing" || !analyzer) return;

        analyzer.getByteFrequencyData(frequencyData);
        if (beatDetector.isBeat(getBassEnergy(frequencyData), now)) {
            beatCount++;
            beatFlash = 1;
            if (beatCount % 2 === 0) addPipe();
        }

        bird.velocity += gravity * deltaSeconds;
        bird.y += bird.velocity * deltaSeconds;
        for (const pipe of pipes) {
            pipe.x -= scrollSpeed * deltaSeconds;
            if (!pipe.passed && pipe.x + pipe.width < bird.x - bird.radius) {
                pipe.passed = true;
                score++;
                updateScore();
            }
            if (hasCollision(bird, pipe, gameHeight)) {
                endGame("Crash! Press Start game to try again.");
                return;
            }
        }
        while (pipes.length && pipes[0].x + pipeWidth < 0) pipes.shift();
        if (bird.y - bird.radius < 0 || bird.y + bird.radius > gameHeight) {
            endGame("Crash! Press Start game to try again.");
        }
        beatFlash = Math.max(0, beatFlash - deltaSeconds * 2.8);
    }

    function endGame(message) {
        state = "over";
        startButton.disabled = false;
        startButton.textContent = "Restart song";
        audio.pause();
        setStatus(message);
        drawGame();
    }

    function drawGame() {
        const background = gameContext.createLinearGradient(0, 0, 0, gameHeight);
        background.addColorStop(0, beatFlash > 0.1 ? "#273a42" : "#17252b");
        background.addColorStop(1, "#0b1216");
        gameContext.fillStyle = background;
        gameContext.fillRect(0, 0, gameWidth, gameHeight);

        gameContext.strokeStyle = "rgba(255,255,255,0.08)";
        gameContext.lineWidth = 1;
        for (let x = 0; x < gameWidth; x += 40) {
            gameContext.beginPath();
            gameContext.moveTo(x, 0);
            gameContext.lineTo(x, gameHeight);
            gameContext.stroke();
        }

        for (const pipe of pipes) {
            gameContext.fillStyle = "#a8db76";
            gameContext.fillRect(pipe.x, 0, pipe.width, pipe.gapTop);
            gameContext.fillRect(pipe.x, pipe.gapBottom, pipe.width, gameHeight - pipe.gapBottom);
            gameContext.fillStyle = "#c3ec8b";
            gameContext.fillRect(pipe.x - 5, pipe.gapTop - 12, pipe.width + 10, 12);
            gameContext.fillRect(pipe.x - 5, pipe.gapBottom, pipe.width + 10, 12);
        }

        gameContext.fillStyle = "#ffd166";
        gameContext.beginPath();
        gameContext.arc(bird.x, bird.y, bird.radius, 0, Math.PI * 2);
        gameContext.fill();
        gameContext.fillStyle = "#17252b";
        gameContext.beginPath();
        gameContext.arc(bird.x + 5, bird.y - 4, 2.5, 0, Math.PI * 2);
        gameContext.fill();

        if (state === "ready" || state === "paused" || state === "over") {
            gameContext.fillStyle = "rgba(0,0,0,0.42)";
            gameContext.fillRect(0, 0, gameWidth, gameHeight);
            gameContext.fillStyle = "#fff";
            gameContext.textAlign = "center";
            gameContext.font = "600 22px system-ui, sans-serif";
            const title = state === "ready"
                ? "Ready when you are"
                : state === "paused" ? "Song paused" : "Song run finished";
            gameContext.fillText(title, gameWidth / 2, gameHeight / 2);
            gameContext.font = "15px system-ui, sans-serif";
            gameContext.fillStyle = "#cfdbd8";
            gameContext.fillText("Flap with Space, ↑, or the button", gameWidth / 2, gameHeight / 2 + 30);
        }
    }

    function drawVisualizer() {
        if (!analyzer || audio.paused) return;
        analyzer.getByteFrequencyData(frequencyData);
        const width = visualizer.width;
        const height = visualizer.height;
        visualizerContext.clearRect(0, 0, width, height);
        const barWidth = width / frequencyData.length;
        visualizerContext.fillStyle = barColor;
        for (let index = 0; index < frequencyData.length; index++) {
            const barHeight = frequencyData[index] / 255 * height;
            visualizerContext.fillRect(index * barWidth, height - barHeight, Math.max(1, barWidth - 1), barHeight);
        }
        root.requestAnimationFrame(drawVisualizer);
    }

    function frame(now) {
        if (state !== "playing") {
            drawGame();
            return;
        }
        const deltaSeconds = previousFrame ? Math.min((now - previousFrame) / 1000, 0.04) : 0;
        previousFrame = now;
        updateGame(deltaSeconds, now);
        drawGame();
        if (state === "playing") root.requestAnimationFrame(frame);
    }

    file.addEventListener("change", async () => {
        if (!file.files.length) return;

        const selectedFile = file.files[0];
        const selection = ++fileSelection;
        if (audioUrl) root.URL.revokeObjectURL(audioUrl);
        audioUrl = root.URL.createObjectURL(selectedFile);
        audio.src = audioUrl;
        audio.load();
        barColor = "white";
        resetGame();
        coverStatus.textContent = "Looking for embedded cover art...";

        try {
            const color = await root.getEmbeddedCoverColor(selectedFile);
            if (selection !== fileSelection) return;
            barColor = color || "white";
            coverStatus.textContent = color
                ? `Visualizer uses the embedded cover's average color (${color}).`
                : "No embedded ID3 cover found; MP3 files with cover art are supported.";
        } catch (error) {
            if (selection !== fileSelection) return;
            coverStatus.textContent = "Could not read embedded cover art; the visualizer will use white.";
            console.error("Could not read embedded cover art:", error);
        }
    });

    startButton.addEventListener("click", async () => {
        if (startButton.disabled) return;
        if (!audio.src) {
            setStatus("Choose an audio file before starting.");
            file.focus();
            return;
        }

        startButton.disabled = true;
        try {
            await connectAudio();
            audio.currentTime = 0;
            await audio.play();
            state = "playing";
            score = 0;
            beatCount = 0;
            beatDetector = createBeatDetector();
            pipes.length = 0;
            bird.y = gameHeight / 2;
            bird.velocity = 0;
            previousFrame = 0;
            updateScore();
            setStatus("Playing — obstacles arrive on every second detected beat.");
            startButton.textContent = "Playing…";
            root.requestAnimationFrame(frame);
        } catch (error) {
            startButton.disabled = false;
            startButton.textContent = "Start game";
            setStatus("The song could not be played. Try choosing the file again.");
            console.error("Could not start song game:", error);
        }
    });

    flapButton.addEventListener("click", flap);
    gameCanvas.addEventListener("pointerdown", flap);
    root.document.addEventListener("keydown", (event) => {
        if (event.code !== "Space" && event.code !== "ArrowUp") return;
        if (event.target.matches("button, input, audio")) return;
        event.preventDefault();
        flap();
    });

    audio.addEventListener("play", () => {
        if (audioContext) audioContext.resume();
        drawVisualizer();
    });
    audio.addEventListener("pause", () => {
        if (state === "playing") {
            state = "paused";
            startButton.disabled = false;
            startButton.textContent = "Restart song";
            setStatus("Paused — press Start game to restart the song.");
            drawGame();
        }
    });
    audio.addEventListener("ended", () => {
        if (state === "playing") {
            state = "over";
            startButton.disabled = false;
            startButton.textContent = "Play again";
            setStatus("Song complete! Press Start game to play again.");
            drawGame();
        }
    });

    resetGame();
})(typeof window !== "undefined" ? window : globalThis);
