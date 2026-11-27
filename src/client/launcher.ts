import { settingsStore } from './settings/SettingsManager';
import './ui/styles.css';
import { DisplayMode, GraphicsPreset } from '../shared/types';

async function initLauncher() {
  const root = document.getElementById('launcher-root')!;
  let ips = ['192.168.0.10'];
  let port = 7777;

  if (window.redlineAPI?.getNetworkInfo) {
    try {
      const net = await window.redlineAPI.getNetworkInfo();
      if (net.ips.length > 0) ips = net.ips;
      port = net.port;
    } catch {}
  }

  const render = () => {
    const cur = settingsStore.get();
    const primaryAddr = `${ips[0]}:${port}`;

    root.innerHTML = `
      <div class="launcher-shell">
        <header class="launcher-titlebar">
          <div class="launcher-brand">
            <span class="brand-dot"></span>
            <span>REDLINE BAY LAUNCHER</span>
            <span class="launcher-ver">BUILD 1.0.0 · WIN64</span>
          </div>
          <button class="launcher-close" id="btn-close-launcher" title="Закрыть">✕</button>
        </header>

        <section class="launcher-hero">
          <canvas id="launcher-hero-canvas" width="980" height="310"></canvas>
          <div class="launcher-hero-overlay">
            <div class="hero-tag">ТАКТИЧЕСКИЙ ЭКСТРАКШЕН · БАЗА · LAN-КООП</div>
            <h1 class="hero-title">REDLINE BAY</h1>
            <p class="hero-lead">
              Рейды по закрытым кварталам Залива вдвоём по Wi-Fi или точке доступа: вскрывай сейфы от отмычек до биометрического ключа «Омега», отстраивай бункер со стрельбищем и забирай татуировки Авторитета после сезонных облав.
            </p>
            <div class="hero-pills">
              <span>5 процедурных районов</span>
              <span>6 цехов базы + Тир</span>
              <span>HDRI 3D PBR + Туман войны</span>
              <span>Автопоиск лобби в одной сети</span>
            </div>
          </div>
        </section>

        <section class="launcher-grid">
          <div class="launcher-panel">
            <div class="panel-head">
              <span>ЛОКАЛЬНАЯ СЕТЬ (WI-FI / ХОТСПОТ)</span>
              <span class="status-ready">ГОТОВО К КООПУ</span>
            </div>
            <div class="lan-address-row">
              <code id="lan-addr-code">${primaryAddr}</code>
              <button class="btn-secondary btn-sm" id="btn-copy-ip">КОПИРОВАТЬ</button>
            </div>
            <p class="panel-hint">
              При подключении к одному роутеру или раздаче интернета с телефона комната находится автоматически по UDP. Если хотспот режет широковещание — отправь другу этот адрес.
            </p>
            <div class="patch-list">
              <div><strong>Патч 1.0:</strong> Скелетные 3D-оперативники, скрытие крыш зданий при входе, калибровка взлома хранилищ и механика поднятия раненого напарника.</div>
            </div>
          </div>

          <div class="launcher-panel">
            <div class="panel-head">
              <span>ПРЕСЕТ ГРАФИКИ И ЭКРАН</span>
              <span class="preset-badge">${cur.preset.toUpperCase()}</span>
            </div>
            <div class="preset-strip">
              ${(['minimal', 'medium', 'high', 'ultra'] as const)
                .map((p) => {
                  const labels: Record<Exclude<GraphicsPreset, 'custom'>, string> = {
                    minimal: 'Минимальные',
                    medium: 'Средние',
                    high: 'Высокие',
                    ultra: 'Ультра',
                  };
                  return `<button class="preset-chip ${cur.preset === p ? 'active' : ''}" data-preset="${p}">${labels[p]}</button>`;
                })
                .join('')}
            </div>

            <div class="display-strip">
              <label>Режим окна:</label>
              <div class="display-btns">
                ${(['windowed', 'borderless', 'fullscreen'] as const)
                  .map((m) => {
                    const names: Record<DisplayMode, string> = {
                      windowed: 'В окне',
                      borderless: 'Без рамок',
                      fullscreen: 'Полный экран',
                    };
                    return `<button class="preset-chip ${cur.displayMode === m ? 'active' : ''}" data-display="${m}">${names[m]}</button>`;
                  })
                  .join('')}
              </div>
            </div>
            <p class="panel-hint">
              Тонкая настройка рендера, теней, отражений мокрого асфальта, лимита FPS, звука и клавиш доступна прямо в игре без перезапуска.
            </p>
          </div>
        </section>

        <footer class="launcher-footer">
          <div class="footer-meta">
            Движок: WebGL2 PBR + HDRI · Автосохранение профиля локально
          </div>
          <button class="btn-launch-primary" id="btn-launch-game">
            ИГРАТЬ В REDLINE BAY
          </button>
        </footer>
      </div>
    `;

    startHeroCanvasAnimation();

    document.getElementById('btn-close-launcher')?.addEventListener('click', () => {
      if (window.redlineAPI?.closeWindow) window.redlineAPI.closeWindow();
      else window.close();
    });

    document.getElementById('btn-copy-ip')?.addEventListener('click', (e) => {
      navigator.clipboard?.writeText(primaryAddr);
      const btn = e.currentTarget as HTMLButtonElement;
      btn.textContent = 'СКОПИРОВАНО';
      setTimeout(() => (btn.textContent = 'КОПИРОВАТЬ'), 1400);
    });

    root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pr = btn.dataset.preset as Exclude<GraphicsPreset, 'custom'>;
        settingsStore.applyPreset(pr);
        render();
      });
    });

    root.querySelectorAll<HTMLButtonElement>('[data-display]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dm = btn.dataset.display as DisplayMode;
        settingsStore.update({ displayMode: dm });
        render();
      });
    });

    document.getElementById('btn-launch-game')?.addEventListener('click', async () => {
      if (window.redlineAPI?.launchMainGame) {
        await window.redlineAPI.launchMainGame();
      } else {
        window.location.href = './index.html';
      }
    });
  };

  render();
}

let animFrame = 0;
function startHeroCanvasAnimation() {
  cancelAnimationFrame(animFrame);
  const canvas = document.getElementById('launcher-hero-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;
  const ctx = canvas.getContext('2d')!;
  const W = canvas.width;
  const H = canvas.height;

  const rain = Array.from({ length: 85 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    len: 12 + Math.random() * 18,
    spd: 7 + Math.random() * 6,
  }));

  const sparks = Array.from({ length: 24 }, () => ({
    x: W * 0.77 + (Math.random() - 0.5) * 30,
    y: H * 0.52 + (Math.random() - 0.5) * 30,
    vx: -1.5 - Math.random() * 3.5,
    vy: -2 + Math.random() * 4,
    life: Math.random(),
  }));

  let t = 0;
  const draw = () => {
    t += 0.016;
    // Moody dusk harbor sky -> wet dock asphalt gradient
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#0f1318');
    bg.addColorStop(0.55, '#182028');
    bg.addColorStop(1, '#121519');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Distant harbor cranes & container silhouettes on right half
    ctx.fillStyle = '#0c0f13';
    ctx.fillRect(W * 0.45, H * 0.58, W * 0.55, H * 0.42);
    // Warehouse roof silhouette
    ctx.beginPath();
    ctx.moveTo(W * 0.48, H * 0.6);
    ctx.lineTo(W * 0.62, H * 0.34);
    ctx.lineTo(W * 0.98, H * 0.24);
    ctx.lineTo(W, H);
    ctx.lineTo(W * 0.48, H);
    ctx.closePath();
    ctx.fillStyle = '#14191f';
    ctx.fill();

    // Warm sodium streetlight + vault glow on right
    const glow = ctx.createRadialGradient(W * 0.78, H * 0.52, 8, W * 0.78, H * 0.52, 220);
    glow.addColorStop(0, 'rgba(218, 148, 56, 0.38)');
    glow.addColorStop(0.45, 'rgba(196, 98, 42, 0.12)');
    glow.addColorStop(1, 'rgba(18, 22, 27, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Stylized massive steel Bank Vault Door on the right side
    const vx = W * 0.79;
    const vy = H * 0.54;
    ctx.save();
    ctx.translate(vx, vy);
    ctx.strokeStyle = 'rgba(130, 142, 155, 0.34)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, 0, 96, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(212, 155, 66, 0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.stroke();

    ctx.rotate(t * 0.22);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 18, Math.sin(a) * 18);
      ctx.lineTo(Math.cos(a) * 72, Math.sin(a) * 72);
      ctx.strokeStyle = 'rgba(212, 155, 66, 0.45)';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    ctx.restore();

    // Thermal drill sparks flying off vault lock
    for (const s of sparks) {
      s.x += s.vx;
      s.y += s.vy;
      s.vy += 0.12;
      s.life -= 0.025;
      if (s.life <= 0) {
        s.x = vx - 56;
        s.y = vy + (Math.random() - 0.5) * 10;
        s.vx = -1.2 - Math.random() * 3.8;
        s.vy = -2.8 + Math.random() * 3.6;
        s.life = 0.7 + Math.random() * 0.3;
      }
      ctx.fillStyle = `rgba(245, 182, 78, ${s.life})`;
      ctx.fillRect(s.x, s.y, 2.5, 2.5);
    }

    // Slanted harbor rain streaks
    ctx.strokeStyle = 'rgba(168, 192, 214, 0.16)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (const r of rain) {
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x - r.len * 0.28, r.y + r.len);
      r.x -= r.spd * 0.28;
      r.y += r.spd;
      if (r.y > H) {
        r.y = -20;
        r.x = Math.random() * (W + 80);
      }
    }
    ctx.stroke();

    // Left vignette for crisp text readability
    const leftGrad = ctx.createLinearGradient(0, 0, W * 0.68, 0);
    leftGrad.addColorStop(0, 'rgba(13, 16, 20, 0.94)');
    leftGrad.addColorStop(0.65, 'rgba(13, 16, 20, 0.76)');
    leftGrad.addColorStop(1, 'rgba(13, 16, 20, 0.05)');
    ctx.fillStyle = leftGrad;
    ctx.fillRect(0, 0, W, H);

    animFrame = requestAnimationFrame(draw);
  };
  draw();
}

initLauncher();
