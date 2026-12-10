/* 拍摄特供版：固定四连单抽 + 自动试听 + 第三抽后解锁全图鉴（SP 除外）
 *
 * 使用方式：
 *   shoot.html            正常开始；刷新页面即回到第一抽
 *   R 键                  重拍（清空演示进度，不写本地存档）
 *
 * 该脚本不会写入 localStorage：persist 被替换为空操作，演示进度只存在内存中。
 */
(() => {
  'use strict';

  const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAABErAAABAAgAZGF0YQAAAAA=';

  const GUEST_CARDS = [
    {
      id: 'shoot-xiaoxingyun',
      title: '小幸运',
      artist: '田馥甄',
      year: 2015,
      genre: '华语流行',
      tags: ['华语', '田馥甄', '电影主题曲', '六维精选', 'preview:itunes'],
      coverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/69/87/7f/69877fbc-cd2c-bb9b-2397-5f3ed14a04a8/Hebe_Little_Happiness_1400.jpg/600x600bb.jpg',
      coverColor: ['#2a1a16', '#c49b58'],
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/87/c4/06/87c40661-1f9e-83ce-261f-dadd787ec9b9/mzaf_14843794054582554985.plus.aac.p.m4a',
      preview_source: 'itunes',
      dimensions: { popularity: 99, influence: 92, awards: 92, sales: 96, charts: 97, longevity: 95 },
      dimension_score: 95.17,
      rank: 0,
      rarity: 'UR',
      rarity_reason: '拍摄特供 · 指定相遇；六维综合 95.17。',
      influence_score: 95.17,
      pack: 'cn'
    },
    {
      id: 'shoot-manmanxihuanni',
      title: '慢慢喜欢你',
      artist: '莫文蔚',
      year: 2018,
      genre: '华语流行',
      tags: ['华语', '莫文蔚', '情歌', '六维精选', 'preview:itunes'],
      coverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/c0/31/a7/c031a72d-f7b0-55bd-d5c6-a7223b8adaa4/cover.jpg/600x600bb.jpg',
      coverColor: ['#1a1024', '#d4af37'],
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/6d/70/50/6d7050d2-6c9a-a788-f460-45265166f378/mzaf_14652091816060298601.plus.aac.p.m4a',
      preview_source: 'itunes',
      dimensions: { popularity: 96, influence: 90, awards: 88, sales: 93, charts: 94, longevity: 92 },
      dimension_score: 92.17,
      rank: 0,
      rarity: 'SSR',
      rarity_reason: '拍摄特供 · 指定相遇；六维综合 92.17。',
      influence_score: 92.17,
      pack: 'cn'
    }
  ];

  const SEQUENCE = [
    { title: '小幸运', unlockAfter: false },
    { title: '慢慢喜欢你', unlockAfter: false },
    { title: '遇见', unlockAfter: true },
    { title: '给我一首歌的时间', sp: true }
  ];

  let step = 0;
  let ready = false;
  let forcedCard = null;
  let installed = false;
  let booting = false;

  const normalize = (value) => String(value || '').replace(/[\s·・…]/g, '');

  function findCard(title) {
    const key = normalize(title);
    return SONG_CARDS.find((card) => normalize(card.title) === key)
      || SONG_CARDS.find((card) => normalize(card.title).includes(key))
      || null;
  }

  function injectGuests() {
    if (SONG_CARDS.some((card) => card.id === GUEST_CARDS[0].id)) return;
    GUEST_CARDS.forEach((card) => {
      SONG_CARDS.push(card);
      CARD_BY_ID.set(card.id, card);
    });
    let serial = Math.max(0, ...CARD_SERIAL.values()) + 1;
    GUEST_CARDS.forEach((card) => {
      CARD_SERIAL.set(card.id, serial);
      serial += 1;
    });
    GENRE_COUNTS = SONG_CARDS.reduce((map, card) => {
      map[card.genre] = (map[card.genre] || 0) + 1;
      return map;
    }, {});
    ATTRIBUTE_CACHE.clear();
  }

  function hideToastContainer() {
    const toast = document.getElementById('toastContainer');
    if (toast) toast.style.display = 'none';
    const fallback = document.getElementById('poolFallbackNotice');
    if (fallback) fallback.hidden = true;
    const warning = document.getElementById('storageWarning');
    if (warning) warning.hidden = true;
  }

  function resetState() {
    try { stopAudioPreview(); } catch (error) { /* ignore */ }
    document.querySelectorAll('.sp-cinematic').forEach((node) => node.remove());
    document.querySelectorAll('.modal').forEach((modal) => {
      modal.hidden = true;
      modal.setAttribute('aria-hidden', 'true');
      modal.classList.remove('is-open');
    });
    document.body.classList.remove('is-locked');
    try { unlockBody(); } catch (error) { /* ignore */ }
    state = defaultState();
    state.introSeen = true;
    uiBusy = false;
    step = 0;
    forcedCard = null;
    renderAll();
    activateTab('draw', { scroll: false });
    hideToastContainer();
  }

  function unlockAllVisible() {
    try {
      SONG_CARDS.forEach((card) => {
        if (card.rarity !== 'SP') state.collection[card.id] = 1;
      });
      renderAll();
    } catch (error) {
      console.warn('[shoot] unlock failed', error);
    }
  }

  function primeAudio() {
    // 在点击手势中解锁页面音频，稍后由结果页自动播放；不影响全局 previewAudio。
    try {
      const primer = new Audio(SILENT_WAV);
      primer.volume = 0;
      const promise = primer.play();
      if (promise && promise.then) {
        promise.then(() => {
          primer.pause();
          primer.removeAttribute('src');
          primer.load();
        }).catch(() => {});
      }
    } catch (error) { /* ignore */ }
  }

  function watchResult(card) {
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      const modal = document.getElementById('resultModal');
      const cinematic = document.querySelector('.sp-cinematic');
      const urActive = document.querySelector('#urVeil.is-active');
      if (modal && !modal.hidden && !cinematic && !urActive) {
        const button = modal.querySelector(`[data-preview-card="${card.id}"]`);
        if (button && !button.disabled) {
          window.clearInterval(timer);
          window.setTimeout(() => {
            if (!button.disabled) playPreviewButton(button);
          }, 450);
        }
      }
      if (Date.now() - startedAt > 25000) window.clearInterval(timer);
    }, 100);
  }

  function shootDraw() {
    if (!ready || uiBusy) return;
    if (step >= SEQUENCE.length) return;
    const entry = SEQUENCE[step];
    const card = findCard(entry.title);
    if (!card) {
      console.warn('[shoot] card not found:', entry.title);
      return;
    }

    forcedCard = card;
    primeAudio();
    const started = performDraw({
      count: 1,
      mode: 'single',
      label: '普通卡包单抽',
      packId: 'normal'
    });
    if (!started) {
      forcedCard = null;
      return;
    }

    step += 1;
    if (entry.unlockAfter) {
      window.setTimeout(unlockAllVisible, 650);
    }
    watchResult(card);
  }

  function install() {
    if (installed) return;
    installed = true;

    const nativeBuildDrawBatch = buildDrawBatch;
    buildDrawBatch = function shootBuildDrawBatch(options) {
      if (forcedCard) {
        const card = forcedCard;
        forcedCard = null;
        return { results: [{ card, guaranteed: false }], guaranteeTriggered: false };
      }
      return nativeBuildDrawBatch(options);
    };

    // 演示进度不写入真实存档
    persist = function shootPersist() { return true; };

    document.addEventListener('click', (event) => {
      const trigger = event.target instanceof Element
        ? event.target.closest('#drawSingle, #packButton, #drawFive')
        : null;
      if (!trigger) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      event.stopPropagation();
      if (trigger.id === 'drawFive') return;
      shootDraw();
    }, true);

    document.addEventListener('keydown', (event) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'r' || event.key === 'R') {
        event.preventDefault();
        window.location.reload();
      }
    });
  }

  function boot() {
    if (ready || booting) return;
    booting = true;
    try {
      persist = function shootPersist() { return true; };
      injectGuests();
      resetState();
      install();
      ready = true;
      console.info('[shoot] ready — single draw sequence: 小幸运 → 慢慢喜欢你 → 遇见 → 给我一首歌的时间');
    } catch (error) {
      console.error('[shoot] boot failed', error);
    } finally {
      booting = false;
      document.documentElement.classList.remove('shoot-booting');
    }
  }

  function waitForGame() {
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      if (typeof state === 'object' && state && Array.isArray(SONG_CARDS) && SONG_CARDS.length > 50) {
        window.clearInterval(timer);
        window.setTimeout(boot, 300);
      } else if (Date.now() - startedAt > 15000) {
        window.clearInterval(timer);
        console.warn('[shoot] game did not become ready');
      }
    }, 100);
  }


  function blockEarlyDraw(event) {
    if (ready) return;
    const target = event.target instanceof Element
      ? event.target.closest('#drawSingle, #packButton, #drawFive')
      : null;
    if (!target) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    event.stopPropagation();
  }

  document.addEventListener('click', blockEarlyDraw, true);
  waitForGame();

  window.__shoot = {
    reset: () => resetState(),
    step: () => step,
    sequence: SEQUENCE.map((entry) => entry.title)
  };
})();
