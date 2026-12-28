// Un recuadro del mosaico: reproduce un canal, cambia de fuente si falla y muestra su estado.
import { el, icon, iconButton, logoImage } from './dom.js';

const START_TIMEOUT_MS = 15000;

const playableUrl = (url) => (location.protocol === 'https:' ? url.replace(/^http:\/\//i, 'https://') : url);
const isHls = (url) => /\.m3u8(\?|#|$)/i.test(url);

export class Tile {
  constructor(channel, { onToggle, onRemove, onFavorite, onDead, onFeatured }) {
    this.onDead = onDead;
    this.channel = channel;
    this.sourceIndex = 0;
    this.audio = false;

    this.video = el('video', { playsinline: true, autoplay: true, preload: 'auto' });
    this.video.muted = true;
    this.video.addEventListener('playing', () => { this.channel.down = false; this.setState('en-vivo'); });
    this.video.addEventListener('waiting', () => this.el.classList.add('esperando'));
    this.video.addEventListener('loadedmetadata', () => {
      this.el.classList.toggle('solo-audio', !this.video.videoWidth);
    });
    this.video.addEventListener('ended', () => this.fail());
    this.video.addEventListener('error', () => { if (!this.hls && this.video.getAttribute('src')) this.fail(); });

    this.message = el('p', { class: 'placa-mensaje' });
    const plate = el('div', { class: 'placa' },
      el('div', { class: 'barras', 'aria-hidden': 'true' }),
      logoImage(channel),
      el('p', { class: 'placa-nombre' }, channel.name),
      this.message,
      el('div', { class: 'placa-botones' },
        el('button', { type: 'button', onclick: () => this.retry() }, 'Reintentar'),
        el('button', { type: 'button', onclick: () => onRemove(this) }, 'Quitar')),
    );

    this.number = el('span', { class: 'umd-numero' });
    this.speaker = el('span', { class: 'umd-audio' }, icon('muted'));
    const label = el('div', { class: 'umd' }, this.number, el('span', { class: 'umd-nombre' }, channel.name), this.speaker);

    this.favoriteButton = iconButton('star', 'Favorito', { onclick: () => onFavorite(this) });
    this.moveButton = iconButton('move', 'Mover (arrastra o usa las flechas)', { 'data-move': true, class: 'btn-mover' });
    const actions = el('div', { class: 'acciones' },
      this.favoriteButton,
      iconButton('close', 'Quitar de la pantalla', { onclick: () => onRemove(this) }),
      this.moveButton);

    this.el = el('div', { class: 'tile', tabindex: '0', role: 'group', 'aria-label': channel.name, 'data-id': channel.id },
      this.video, plate, label, actions);
    let clickTimer = 0;
    this.el.addEventListener('click', (event) => {
      if (event.target.closest('button')) return;
      clearTimeout(clickTimer);
      clickTimer = setTimeout(() => onToggle(this), 250);
    });
    this.el.addEventListener('dblclick', (event) => {
      if (event.target.closest('button')) return;
      clearTimeout(clickTimer);
      onFeatured(this);
    });
    this.el.addEventListener('keydown', (event) => {
      if (event.target === this.el && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        onToggle(this);
      }
    });
    this.load();
  }

  setState(state, message = '') {
    this.el.dataset.estado = state;
    this.el.classList.remove('esperando');
    this.message.textContent = message;
    if (state === 'en-vivo') clearTimeout(this.watchdog);
  }

  load() {
    this.stop();
    const source = this.channel.sources[this.sourceIndex];
    if (source.embed) {
      if (this.audio) this.loadEmbed(source.url);
      else this.setState('en-vivo');
      return;
    }
    const url = playableUrl(source.url);
    const total = this.channel.sources.length;
    this.setState('cargando', total > 1 ? `Conectando… fuente ${this.sourceIndex + 1} de ${total}` : 'Conectando…');
    // A una fuente ya marcada como caída se le da menos tiempo.
    this.watchdog = setTimeout(() => this.fail(), source.status === 'down' ? START_TIMEOUT_MS / 3 : START_TIMEOUT_MS);

    const { Hls } = window;
    if (isHls(url) && Hls?.isSupported()) {
      let networkRetries = 1;
      let mediaRetries = 1;
      this.hls = new Hls({ capLevelToPlayerSize: true, maxBufferLength: 20, backBufferLength: 10 });
      this.hls.on(Hls.Events.ERROR, (_, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries-- > 0) this.hls.recoverMediaError();
        else if (data.type === Hls.ErrorTypes.NETWORK_ERROR && this.el.dataset.estado === 'en-vivo' && networkRetries-- > 0) this.hls.startLoad();
        else this.fail();
      });
      this.hls.loadSource(url);
      this.hls.attachMedia(this.video);
    } else {
      this.video.src = url;
    }
    this.play();
  }

  /** Reproductor web del canal. Para cambiar el audio hay que volver a cargarlo. */
  loadEmbed(url) {
    this.setState('cargando', 'Abriendo el reproductor del canal…');
    this.watchdog = setTimeout(() => this.fail(), START_TIMEOUT_MS);
    const sep = url.includes('?') ? '&' : '?';
    this.frame = el('iframe', {
      src: `${url}${sep}autoplay=true&mute=${this.audio ? 'false' : 'true'}`,
      title: this.channel.name,
      allow: 'autoplay; encrypted-media; gyroscope; picture-in-picture',
      referrerpolicy: 'no-referrer',
      tabindex: '-1',
    });
    this.frame.addEventListener('load', () => { this.channel.down = false; this.setState('en-vivo'); });
    this.el.prepend(this.frame);
  }

  play() {
    if (this.frame) return;
    this.video.play().catch((error) => {
      // El navegador puede impedir que un canal con sonido parta solo.
      if (error.name === 'NotAllowedError' && !this.video.muted) {
        this.video.muted = true;
        this.video.play().catch(() => {});
      }
    });
  }

  fail() {
    if (this.sourceIndex + 1 < this.channel.sources.length) {
      this.sourceIndex += 1;
      this.load();
      return;
    }
    this.stop();
    this.setState('sin-senal', 'Sin señal');
    this.onDead?.(this);
  }

  retry() {
    this.sourceIndex = 0;
    this.load();
  }

  stop() {
    clearTimeout(this.watchdog);
    this.hls?.destroy();
    this.hls = null;
    if (this.frame) {
      this.frame.src = 'about:blank';
      this.frame.remove();
      this.frame = null;
    }
    this.el?.classList.remove('solo-audio');
    this.video.removeAttribute('src');
    this.video.load();
  }

  setAudio(on) {
    if (this.audio === on) return;
    this.audio = on;
    this.video.muted = !on;
    this.el.classList.toggle('al-aire', on);
    this.speaker.replaceChildren(icon(on ? 'sound' : 'muted'));
    if (this.channel.sources[this.sourceIndex]?.embed) {
      if (on) this.load();
      else this.stop();
    } else if (on) {
      this.play();
    }
  }

  setFavorite(on) {
    this.favoriteButton.setAttribute('aria-pressed', String(on));
  }

  setNumber(index) {
    this.number.textContent = index < 9 ? String(index + 1) : '';
  }

  destroy() {
    this.stop();
    this.el.remove();
  }
}
