class VoteScope {
    constructor(canvas, scale) {
        this.canvas = canvas;
        this.scale = scale;
        this.context = canvas.getContext('2d');
        this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
        this.clock = new Intl.DateTimeFormat('zh-CN', {
            timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', second: '2-digit',
        });
        this.traces = [
            ['understand', '#74dfc6'],
            ['unsure', '#ffc779'],
            ['not_understand', '#f5a4c4'],
        ];

        new ResizeObserver(([entry]) => {
            this.width = entry.contentRect.width;
            this.height = entry.contentRect.height;
            const ratio = window.devicePixelRatio || 1;
            canvas.width = Math.round(this.width * ratio);
            canvas.height = Math.round(this.height * ratio);
            this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
            this.render(performance.now());
        }).observe(canvas);
        new IntersectionObserver(([entry]) => {
            this.visible = entry.isIntersecting;
            this.render(performance.now());
        }).observe(canvas);
        this.reducedMotion.addEventListener('change', () => this.render(performance.now()));
    }

    update(timeline, live) {
        this.timeline = timeline;
        this.live = live;
        this.receivedAt = performance.now();
        this.render(this.receivedAt);
    }

    render(now) {
        cancelAnimationFrame(this.frame);
        if (!this.timeline || !this.width || !this.visible) {
            return;
        }
        const moving = this.live && !this.reducedMotion.matches;
        const elapsed = moving ? Math.min(2, (now - this.receivedAt) / 1000) : 0;
        this.draw(this.timeline.cursor_at + elapsed);
        if (moving) {
            this.frame = requestAnimationFrame(time => this.render(time));
        }
    }

    draw(end) {
        const { context: ctx, width, height, timeline } = this;
        const left = 14;
        const right = width - 14;
        const top = 31;
        const bottom = height - 30;
        const lane = (bottom - top) / this.traces.length;
        const start = end - timeline.window;
        const x = second => left + (second - start) / timeline.window * (right - left);
        const buckets = new Map(timeline.points.map(point => [point.at, point]));
        const maxVotes = Math.max(1, ...timeline.points.flatMap(
            point => this.traces.map(([key]) => point[key] ?? 0)
        ));
        const scale = `每轨满格 ${maxVotes} 票/秒`;
        if (this.scale.textContent !== scale) this.scale.textContent = scale;

        ctx.clearRect(0, 0, width, height);
        ctx.font = '11px Bahnschrift, "Microsoft YaHei UI", sans-serif';
        ctx.strokeStyle = '#374464';
        ctx.fillStyle = '#b6c5e2';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';
        const tick = width < 490 ? 20 : 10;
        for (let second = Math.ceil(start / tick) * tick; second <= end; second += tick) {
            const pos = x(second);
            ctx.beginPath();
            ctx.moveTo(pos, top);
            ctx.lineTo(pos, bottom);
            ctx.stroke();
            if (pos >= left + 20 && pos <= right - 20) {
                ctx.fillText(this.clock.format(new Date(second * 1000)), pos, height - 13);
            }
        }

        ctx.save();
        ctx.beginPath();
        ctx.rect(left, 0, right - left, bottom);
        ctx.clip();
        for (const section of timeline.sections) {
            if (section.started_at < start || section.started_at > end) continue;
            const pos = x(section.started_at);
            ctx.strokeStyle = '#ab98f0';
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(pos, top - 6);
            ctx.lineTo(pos, bottom);
            ctx.stroke();
            ctx.setLineDash([]);
        }

        const cursorSection = timeline.sections.at(-1);
        if (cursorSection) {
            ctx.textAlign = 'left';
            ctx.fillStyle = '#dfd6ff';
            let labelUntil = left;
            for (const section of timeline.sections) {
                if (section.started_at < start && section !== cursorSection) continue;
                const label = `第 ${section.number} 题`;
                const labelWidth = ctx.measureText(label).width;
                const pos = Math.min(right - labelWidth, Math.max(left, x(section.started_at) + 5));
                if (pos < labelUntil) continue;
                ctx.fillText(label, pos, 13);
                labelUntil = pos + labelWidth + 12;
            }
        }

        if (timeline.sections.length) {
            const visibleStart = Math.max(start, timeline.sections[0].started_at);
            this.traces.forEach(([key, color], index) => {
                const baseline = top + (index + 1) * lane - 5;
                ctx.strokeStyle = '#374464';
                ctx.beginPath();
                ctx.moveTo(left, baseline);
                ctx.lineTo(right, baseline);
                ctx.stroke();

                ctx.strokeStyle = color;
                ctx.lineWidth = 1.75;
                ctx.beginPath();
                let first = true;
                for (let second = Math.floor(visibleStart); second <= end; second++) {
                    const count = buckets.get(second)?.[key] ?? 0;
                    const y = baseline - count / maxVotes * (lane - 12);
                    const pos = x(Math.max(second, visibleStart));
                    if (first) {
                        ctx.moveTo(pos, y);
                        first = false;
                    } else {
                        ctx.lineTo(pos, y);
                    }
                    ctx.lineTo(x(Math.min(second + 1, end)), y);
                }
                ctx.stroke();
                ctx.lineWidth = 1;
            });
        } else {
            ctx.fillStyle = '#b6c5e2';
            ctx.fillText('开始投票后显示波形', width / 2, (top + bottom) / 2);
        }
        ctx.restore();
    }
}
