/* STELLOKE - Apple Music Web & Mobile Style Player + Playlists + Auto-Next + Lyrics Editor */
const $ = id => document.getElementById(id);

const hasJa = s => /[\u3040-\u30ff\u4e00-\u9fff]/.test(s);
const hasKo = s => /[\uac00-\ud7a3]/.test(s);
const CREDIT = /cover|커버|아야츠노|사키하네|시라유키|네네코|아카네|아라하시|텐코|아오쿠모|하나코|유즈하|시즈키|코가네|하나요|토키노|아이리|藍璃|(^|\s)(yuni|huya|hina|mashiro|lize|tabi|buki|rin|nana|riko|toa|lang|hiyori|mary|kanna)(\s|$)/i;

function splitTop(s) {
  const out = []; let d = 0, cur = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if ("([（『「".includes(c)) d++;
    else if (")]）』」".includes(c)) d = Math.max(0, d - 1);
    if (d === 0 && (c === "/" || c === "|" || c === "ㅣ")) { out.push(cur); cur = ""; continue; }
    if (d === 0 && (s.startsWith(" - ", i) || s.startsWith(" – ", i))) { out.push(cur); cur = ""; i += 2; continue; }
    cur += c;
  }
  out.push(cur);
  return out;
}

function parseTitle(raw) {
  const s = raw.replace(/\[4K\]/g, " ").replace(/【([^】]*)】/g, (m, x) => CREDIT.test(x) ? " " : " " + x + " ");
  const parts = splitTop(s).map(x => x.trim()).filter(Boolean);
  const main = parts.find(p => !CREDIT.test(p)) || raw;
  let ja = "", ko = main;
  const g = [...main.matchAll(/[\(\[（『「]([^\)\]）』」]*)[\)\]）』」]/g)].find(x => hasJa(x[1]));
  const h = main.match(/^(.*?)\s*[\(（]([^\)）]*)[\)）]/);
  if (g) { ja = g[1].trim(); ko = main.replace(g[0], "").trim(); }
  else if (h && hasJa(h[1]) && hasKo(h[2])) { ja = h[1].trim(); ko = h[2].trim(); }
  else if (hasJa(main) && !hasKo(main)) { ja = main; ko = ""; }
  return { ko, ja };
}

function norm(str) {
  return (str || "").toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s\-_・·.,!?'"“”‘’【】「」『』()\[\]]/g, "");
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
}

function formatSec(sec) {
  const n = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(n / 60);
  const s = n % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

const memberName = id => (MEMBERS.find(m => m.id === id) || {}).name || id;
const thumbUrl = vid => `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`;

const FAV_KEY = "stelloke_favs_v1";
const THEME_KEY = "stelloke_theme_v1";
const CUSTOM_LYRICS_KEY = "stelloke_custom_lyrics_v1";
const CUSTOM_VIDEOS_KEY = "stelloke_custom_videos_v1";
const PLAYLISTS_KEY = "stelloke_playlists_v1";

let favorites = new Set(JSON.parse(localStorage.getItem(FAV_KEY) || "[]"));
let customLyricsMap = {};
try {
  customLyricsMap = JSON.parse(localStorage.getItem(CUSTOM_LYRICS_KEY) || "{}");
} catch (e) {
  customLyricsMap = {};
}

let customVideosList = [];
try {
  customVideosList = JSON.parse(localStorage.getItem(CUSTOM_VIDEOS_KEY) || "[]");
  if (!Array.isArray(customVideosList)) customVideosList = [];
} catch (e) {
  customVideosList = [];
}

let userPlaylists = [];
try {
  userPlaylists = JSON.parse(localStorage.getItem(PLAYLISTS_KEY) || "[]");
  if (!Array.isArray(userPlaylists)) userPlaylists = [];
} catch (e) {
  userPlaylists = [];
}

function saveFavs() {
  localStorage.setItem(FAV_KEY, JSON.stringify([...favorites]));
}
function saveCustomLyricsMap() {
  try {
    localStorage.setItem(CUSTOM_LYRICS_KEY, JSON.stringify(customLyricsMap));
  } catch (e) {}
}
function saveCustomVideosList() {
  try {
    localStorage.setItem(CUSTOM_VIDEOS_KEY, JSON.stringify(customVideosList));
  } catch (e) {}
}
function savePlaylists() {
  try {
    localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(userPlaylists));
  } catch (e) {}
}

function getMergedSongData(videoId) {
  const base = (typeof SONGS_DATA !== "undefined" && SONGS_DATA[videoId]) || {};
  const custom = customLyricsMap[videoId];
  if (custom && Array.isArray(custom.lyrics)) {
    return { ...base, lyrics: custom.lyrics };
  }
  return base;
}

function buildSongItem(v) {
  const d = getMergedSongData(v.videoId);
  const parsed = parseTitle(v.title);
  const it = {
    youtubeId: v.videoId,
    member: v.member,
    rawTitle: v.title,
    titleKo: d.titleKo || parsed.ko,
    titleJa: d.titleJa || parsed.ja,
    aliases: d.aliases || [],
    lyrics: Array.isArray(d.lyrics) ? d.lyrics : []
  };
  it.haystack = norm([it.rawTitle, it.titleKo, it.titleJa, ...it.aliases, memberName(it.member)].join(" "));
  return it;
}

const mergedVideosMap = new Map();
customVideosList.forEach(v => {
  if (v && v.videoId) mergedVideosMap.set(v.videoId, v);
});
VIDEOS.forEach(v => {
  if (v && v.videoId && !mergedVideosMap.has(v.videoId)) {
    mergedVideosMap.set(v.videoId, v);
  }
});

const items = [...mergedVideosMap.values()].map(buildSongItem);

/* ================= 상태 ================= */
let activeRoute = "home";
let activePlaylistId = null; // null | "favorites" | "member:<id>" | user playlist id
let colMemberFilter = "all";
let globalQuery = "";
let playQueue = [...items];
let currentSong = null;
let isPlaying = false;
let shuffleMode = false;
let repeatMode = "all"; // "all" | "one" | "off"
let fontScale = 1;
let modalTargetVideoId = null;

let ytPlayer = null;
let ytReady = false;
let ytApiLoaded = false;
let pendingVideoId = null;
let pendingAutoplay = false;
let progressTimer = null;

/* ================= 다크모드 & 네트워크 상태 ================= */
function applyTheme(dark) {
  document.documentElement.classList.toggle("dark", dark);
  document.body.classList.toggle("dark", dark);
  if (currentSong && currentSong.member) {
    applyMemberAccent(currentSong.member);
  }
  $("theme-btn").textContent = dark ? "라이트" : "다크";
  if ($("mobile-theme-btn")) $("mobile-theme-btn").textContent = dark ? "라이트" : "다크";
  $("meta-theme").setAttribute("content", dark ? "#1c1c1e" : "#ffffff");
  localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
}

function updateNetworkState() {
  const online = navigator.onLine;
  document.documentElement.classList.toggle("offline-mode", !online);
  document.body.classList.toggle("offline-mode", !online);
  if ($("stat-net")) $("stat-net").textContent = online ? "온라인" : "오프라인";
  if ($("video-box")) $("video-box").hidden = !online;
  if (online && !ytApiLoaded && location.protocol !== "file:") {
    loadYouTubeAPI();
  }
}

/* ================= 모바일 드로어 & 왼쪽 모서리 스와이프 ================= */
function openDrawer() {
  $("am-sidebar").classList.add("open");
  $("drawer-backdrop").hidden = false;
}
function closeDrawer() {
  $("am-sidebar").classList.remove("open");
  $("drawer-backdrop").hidden = true;
}

$("mobile-menu-btn").onclick = openDrawer;
$("drawer-close").onclick = closeDrawer;
$("drawer-backdrop").onclick = closeDrawer;

let edgeStartX = 0, edgeStartY = 0, edgeActive = false;
document.addEventListener("touchstart", e => {
  if (!e.touches || !e.touches.length) return;
  const t = e.touches[0];
  if (t.clientX <= 28 && !$("am-sidebar").classList.contains("open")) {
    edgeStartX = t.clientX;
    edgeStartY = t.clientY;
    edgeActive = true;
  } else {
    edgeActive = false;
  }
}, { passive: true });

document.addEventListener("touchmove", e => {
  if (!edgeActive || !e.touches || !e.touches.length) return;
  const t = e.touches[0];
  const dx = t.clientX - edgeStartX;
  const dy = Math.abs(t.clientY - edgeStartY);
  if (dx > 24 && dx > dy * 1.2 && e.cancelable) {
    e.preventDefault();
  }
}, { passive: false });

document.addEventListener("touchend", e => {
  if (!edgeActive) return;
  edgeActive = false;
  const ch = e.changedTouches && e.changedTouches[0];
  if (!ch) return;
  const dx = ch.clientX - edgeStartX;
  const dy = Math.abs(ch.clientY - edgeStartY);
  if (dx >= 50 && dx > dy * 1.2) {
    openDrawer();
  }
}, { passive: true });

/* ================= YouTube IFrame API & 하단 플레이어 동기화 ================= */
function loadYouTubeAPI() {
  if (ytApiLoaded) return;
  ytApiLoaded = true;
  const tag = document.createElement("script");
  tag.src = "https://www.youtube.com/iframe_api";
  document.head.appendChild(tag);
}

window.onYouTubeIframeAPIReady = function () {
  const vid = pendingVideoId || (currentSong && currentSong.youtubeId) || (items[0] && items[0].youtubeId) || "bRa_zAaaCCE";
  ytPlayer = new YT.Player("yt-player", {
    videoId: vid,
    playerVars: {
      playsinline: 1,
      rel: 0,
      modestbranding: 1,
      origin: location.origin
    },
    events: {
      onReady: () => {
        ytReady = true;
        $("video-notice").hidden = true;
        if (pendingVideoId) {
          if (pendingAutoplay) ytPlayer.loadVideoById(pendingVideoId);
          else ytPlayer.cueVideoById(pendingVideoId);
          pendingVideoId = null;
          pendingAutoplay = false;
        }
        startProgressLoop();
      },
      onStateChange: ev => {
        if (ev.data === YT.PlayerState.PLAYING) {
          isPlaying = true;
          $("dock-play").textContent = "⏸";
        } else if (ev.data === YT.PlayerState.PAUSED || ev.data === YT.PlayerState.CUED) {
          isPlaying = false;
          $("dock-play").textContent = "▶";
        } else if (ev.data === YT.PlayerState.ENDED) {
          isPlaying = false;
          $("dock-play").textContent = "▶";
          handleTrackEnded();
        }
      },
      onError: () => {
        $("video-notice").hidden = false;
        $("video-notice").textContent = "외부 재생이 제한된 영상입니다. 'YouTube ↗' 버튼으로 열어 주세요.";
      }
    }
  });
};

function startProgressLoop() {
  if (progressTimer) clearInterval(progressTimer);
  progressTimer = setInterval(() => {
    if (!ytReady || !ytPlayer || typeof ytPlayer.getCurrentTime !== "function") return;
    const cur = ytPlayer.getCurrentTime() || 0;
    const dur = ytPlayer.getDuration() || 0;
    $("dock-time").textContent = `${formatSec(cur)} / ${formatSec(dur)}`;
    if (dur > 0) {
      $("dock-seek").value = String(Math.min(100, Math.round((cur / dur) * 100)));
    }
  }, 500);
}

function handleTrackEnded() {
  if (repeatMode === "one" && currentSong) {
    playTrack(currentSong, playQueue, true);
    return;
  }
  if (repeatMode === "off") return;
  playStep(1);
}

function playStep(step = 1) {
  const q = playQueue.length ? playQueue : items;
  if (!q.length) return;
  if (!currentSong) {
    playTrack(q[0], q, true);
    return;
  }
  if (shuffleMode && q.length > 1) {
    const candidates = q.filter(x => x.youtubeId !== currentSong.youtubeId);
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    playTrack(pick, q, true);
    return;
  }
  const idx = q.findIndex(x => x.youtubeId === currentSong.youtubeId);
  const nextIdx = idx === -1 ? 0 : (idx + step + q.length) % q.length;
  playTrack(q[nextIdx], q, true);
}


function hexToRgb(hex) {
  const clean = String(hex || "").replace("#", "").trim();
  if (clean.length !== 6) return { r: 250, g: 45, b: 85 };
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16)
  };
}

const LAST_MEMBER_KEY = "stelloke_last_member_v1";

function applyMemberAccent(memberId) {
  if (!memberId) return;
  try { localStorage.setItem(LAST_MEMBER_KEY, memberId); } catch (e) {}
  const m = MEMBERS.find(x => x.id === memberId);
  const baseHex = (m && m.color) ? m.color : "#fa2d55";
  const { r, g, b } = hexToRgb(baseHex);
  const darkHex = "#" + [r, g, b].map(v => Math.max(0, Math.round(v * 0.84)).toString(16).padStart(2, "0")).join("");
  const isDark = document.documentElement.classList.contains("dark") || document.body.classList.contains("dark");
  const softAlpha = isDark ? 0.24 : 0.14;
  const softVal = `rgba(${r}, ${g}, ${b}, ${softAlpha})`;

  [document.documentElement, document.body].forEach(el => {
    if (!el) return;
    el.style.setProperty("--accent", baseHex);
    el.style.setProperty("--accent-hover", darkHex);
    el.style.setProperty("--accent-soft", softVal);
  });
}

function playTrack(song, queueList = null, autoplay = true, openSheet = false) {
  if (!song) return;
  if (Array.isArray(queueList) && queueList.length) {
    playQueue = [...queueList];
  }
  currentSong = song;
  applyMemberAccent(song.member);

  // 하단 플로팅 독 업데이트
  $("dock-thumb").src = thumbUrl(song.youtubeId);
  $("dock-title").textContent = song.titleKo || song.titleJa;
  $("dock-artist").textContent = memberName(song.member);
  $("dock-seek").value = "0";
  $("dock-time").textContent = "0:00 / 0:00";

  // 지금 재생 중 시트 업데이트
  $("np-badge").textContent = memberName(song.member);
  $("dlg-member-name").textContent = memberName(song.member);
  $("np-title").textContent = song.titleKo || song.titleJa;
  $("np-sub").textContent = song.titleKo && song.titleJa ? song.titleJa : song.rawTitle;
  $("np-yt-link").href = "https://www.youtube.com/watch?v=" + song.youtubeId;
  updateNowPlayingFavBtn();
  renderLyrics();
  renderQueueList();

  if (activeRoute === "songs" || activeRoute === "favorites" || activeRoute === "playlist") {
    renderCollectionTracks();
  }
  if (activeRoute === "home") {
    renderHomeFeatured();
  }

  if (openSheet) {
    $("now-playing-sheet").hidden = false;
  }

  if (navigator.onLine) {
    $("video-box").hidden = false;
    if (location.protocol === "file:") {
      $("video-notice").hidden = false;
      $("video-notice").innerHTML = "로컬 파일(<code>file://</code>)에서는 유튜브 재생이 제한됩니다. <strong>로컬서버실행.bat</strong>으로 열어 주세요.";
    } else {
      $("video-notice").hidden = true;
      if (!ytApiLoaded) {
        pendingVideoId = song.youtubeId;
        pendingAutoplay = autoplay;
        loadYouTubeAPI();
      } else if (ytReady && ytPlayer && typeof ytPlayer.loadVideoById === "function") {
        if (autoplay) ytPlayer.loadVideoById(song.youtubeId);
        else ytPlayer.cueVideoById(song.youtubeId);
      } else {
        pendingVideoId = song.youtubeId;
        pendingAutoplay = autoplay;
      }
    }
  } else {
    $("video-box").hidden = true;
  }
}

function updateNowPlayingFavBtn() {
  if (!currentSong) return;
  $("np-fav-btn").textContent = favorites.has(currentSong.youtubeId) ? "★" : "☆";
}

function renderLyrics() {
  const scroll = $("lyrics-scroll");
  scroll.innerHTML = "";
  if (!currentSong || !currentSong.lyrics.length) {
    scroll.innerHTML = `<div class="empty-msg">아직 가사가 등록되지 않은 곡입니다.</div>`;
    return;
  }
  currentSong.lyrics.forEach(line => {
    const div = document.createElement("div");
    div.className = "line-box";
    div.innerHTML = `
      <div class="line-ja">${escapeHtml(line.ja || "")}</div>
      ${line.ko ? `<div class="line-ko">${escapeHtml(line.ko)}</div>` : ""}
      ${line.tr ? `<div class="line-tr">${escapeHtml(line.tr)}</div>` : ""}
    `;
    scroll.appendChild(div);
  });
  scroll.scrollTop = 0;
}

function renderQueueList() {
  const box = $("queue-list");
  if (!box) return;
  box.innerHTML = "";
  playQueue.slice(0, 60).forEach(it => {
    const btn = document.createElement("button");
    btn.className = "queue-item" + (currentSong && currentSong.youtubeId === it.youtubeId ? " current" : "");
    btn.textContent = `[${memberName(it.member)}] ${it.titleKo || it.titleJa}`;
    btn.onclick = () => {
      playTrack(it, playQueue, true, false);
      $("queue-popover").hidden = true;
    };
    box.appendChild(btn);
  });
}

/* ================= 라우팅 (Apple Music 뷰 전환) ================= */
function navigateTo(route, param = null) {
  activeRoute = route;
  activePlaylistId = param;
  $("now-playing-sheet").hidden = true;

  document.querySelectorAll(".sb-nav-item").forEach(btn => {
    const match = btn.dataset.route === route && (!param || btn.dataset.plId === param);
    btn.classList.toggle("active", match);
  });
  document.querySelectorAll(".m-tab").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.route === route);
  });

  const views = {
    home: $("view-home"),
    collection: $("view-collection"),
    artists: $("view-artists"),
    editor: $("view-editor"),
    info: $("view-info")
  };

  let targetKey = "home";
  if (route === "songs" || route === "favorites" || route === "playlist") targetKey = "collection";
  else if (route === "artists") targetKey = "artists";
  else if (route === "editor") targetKey = "editor";
  else if (route === "info") targetKey = "info";

  Object.entries(views).forEach(([k, el]) => {
    if (!el) return;
    const show = k === targetKey;
    el.hidden = !show;
    el.style.display = show ? "" : "none";
  });

  closeDrawer();

  if (targetKey === "home") renderHomeView();
  if (targetKey === "collection") renderCollectionView();
  if (targetKey === "artists") renderArtistsView();
  if (targetKey === "editor") initEditorIfNeeded();
  if (targetKey === "info") updateStats();
}

/* ================= 플레이리스트 관리 ================= */
function renderSidebarPlaylists() {
  const wrap = $("sb-playlist-list");
  wrap.innerHTML = "";
  userPlaylists.forEach(pl => {
    const btn = document.createElement("button");
    btn.className = "sb-nav-item";
    btn.dataset.route = "playlist";
    btn.dataset.plId = pl.id;
    btn.innerHTML = `<span class="sb-ico">♫</span><span>${escapeHtml(pl.name)}</span>`;
    btn.onclick = () => navigateTo("playlist", pl.id);
    wrap.appendChild(btn);
  });
}

function createPlaylist(name) {
  const trimmed = String(name || "").trim();
  if (!trimmed) return null;
  const pl = {
    id: "pl_" + Date.now(),
    name: trimmed,
    videoIds: []
  };
  userPlaylists.push(pl);
  savePlaylists();
  renderSidebarPlaylists();
  if (activeRoute === "home") renderHomeView();
  return pl;
}

function openAddToPlaylistModal(videoId) {
  modalTargetVideoId = videoId;
  const song = items.find(x => x.youtubeId === videoId);
  $("pl-modal-song-name").textContent = song ? `${song.titleKo || song.titleJa} — ${memberName(song.member)}` : "";
  const list = $("pl-modal-list");
  list.innerHTML = "";

  // 즐겨찾기 토글 버튼도 맨 위에 제공
  const favBtn = document.createElement("button");
  favBtn.className = "modal-pl-btn";
  const isFav = favorites.has(videoId);
  favBtn.textContent = isFav ? "★ 즐겨찾는 노래에서 제거" : "☆ 즐겨찾는 노래에 추가";
  favBtn.onclick = () => {
    if (favorites.has(videoId)) favorites.delete(videoId);
    else favorites.add(videoId);
    saveFavs();
    updateNowPlayingFavBtn();
    $("pl-modal-backdrop").hidden = true;
    if (activeRoute === "collection") renderCollectionView();
    if (activeRoute === "home") renderHomeView();
  };
  list.appendChild(favBtn);

  userPlaylists.forEach(pl => {
    const btn = document.createElement("button");
    btn.className = "modal-pl-btn";
    const exists = pl.videoIds.includes(videoId);
    btn.textContent = exists ? `✓ ${pl.name} (추가됨)` : `+ ${pl.name}`;
    btn.onclick = () => {
      if (!pl.videoIds.includes(videoId)) {
        pl.videoIds.push(videoId);
      } else {
        pl.videoIds = pl.videoIds.filter(id => id !== videoId);
      }
      savePlaylists();
      $("pl-modal-backdrop").hidden = true;
      if (activeRoute === "collection" && activePlaylistId === pl.id) renderCollectionView();
      if (activeRoute === "home") renderHomeView();
    };
    list.appendChild(btn);
  });

  $("pl-modal-new-input").value = "";
  $("pl-modal-backdrop").hidden = false;
}

/* ================= 1. 홈 뷰 렌더링 ================= */
function renderHomeView() {
  // 아티스트 칩
  const artistRow = $("home-artist-row");
  artistRow.innerHTML = "";
  MEMBERS.forEach(m => {
    const btn = document.createElement("button");
    btn.className = "artist-pill";
    btn.style.display = "inline-flex";
    btn.style.alignItems = "center";
    const img = document.createElement("img");
    img.src = `avatars/${m.id}.png`;
    img.alt = "";
    img.className = "home-artist-thumb";
    img.onerror = function () { this.remove(); };
    const span = document.createElement("span");
    span.textContent = m.name;
    btn.appendChild(img);
    btn.appendChild(span);
    btn.onclick = () => {
      colMemberFilter = m.id;
      navigateTo("songs");
    };
    artistRow.appendChild(btn);
  });

  // 플레이리스트 카드 (즐겨찾기 + 사용자 플레이리스트)
  const cardGrid = $("home-playlist-cards");
  cardGrid.innerHTML = "";

  const favCard = document.createElement("button");
  favCard.className = "pl-card";
  const firstFav = items.find(x => favorites.has(x.youtubeId));
  favCard.innerHTML = `
    <div class="pl-card-cover">${firstFav ? `<img src="${thumbUrl(firstFav.youtubeId)}" alt="">` : "★"}</div>
    <div class="pl-card-name">즐겨찾는 노래</div>
    <div class="pl-card-sub">${favorites.size}곡</div>
  `;
  favCard.onclick = () => navigateTo("favorites");
  cardGrid.appendChild(favCard);

  userPlaylists.forEach(pl => {
    const card = document.createElement("button");
    card.className = "pl-card";
    const firstId = pl.videoIds[0];
    card.innerHTML = `
      <div class="pl-card-cover">${firstId ? `<img src="${thumbUrl(firstId)}" alt="">` : "♫"}</div>
      <div class="pl-card-name">${escapeHtml(pl.name)}</div>
      <div class="pl-card-sub">${pl.videoIds.length}곡</div>
    `;
    card.onclick = () => navigateTo("playlist", pl.id);
    cardGrid.appendChild(card);
  });

  renderHomeFeatured();
}

function renderHomeFeatured() {
  const wrap = $("home-featured-songs");
  wrap.innerHTML = "";
  const featured = items.filter(x => x.lyrics.length > 0).slice(0, 8);
  featured.forEach(it => {
    wrap.appendChild(buildTrackRow(it, featured));
  });
}

/* ================= 2. 컬렉션(노래 / 즐겨찾기 / 플레이리스트) 뷰 ================= */
function getCollectionSongs() {
  let base = items;
  if (activeRoute === "favorites") {
    base = items.filter(it => favorites.has(it.youtubeId));
  } else if (activeRoute === "playlist" && activePlaylistId) {
    const pl = userPlaylists.find(p => p.id === activePlaylistId);
    base = pl ? pl.videoIds.map(id => items.find(x => x.youtubeId === id)).filter(Boolean) : [];
  }

  const nq = norm(globalQuery);
  const onlyLyrics = $("filter-only-lyrics").checked;
  const onlyFav = $("filter-only-fav").checked;

  return base.filter(it => {
    if (activeRoute === "songs" && colMemberFilter !== "all" && it.member !== colMemberFilter) return false;
    if (onlyLyrics && !it.lyrics.length) return false;
    if (onlyFav && !favorites.has(it.youtubeId)) return false;
    if (nq && !it.haystack.includes(nq)) return false;
    return true;
  });
}

function renderCollectionView() {
  const memberPills = $("col-member-pills");
  memberPills.innerHTML = "";

  if (activeRoute === "songs") {
    [{ id: "all", name: "전체" }, ...MEMBERS].forEach(m => {
      const b = document.createElement("button");
      b.textContent = m.name;
      b.classList.toggle("active", colMemberFilter === m.id);
      b.onclick = () => {
        colMemberFilter = m.id;
        renderCollectionView();
      };
      memberPills.appendChild(b);
    });
  }

  const list = getCollectionSongs();
  const artBox = $("col-artwork");
  const delBtn = $("col-delete-pl-btn");
  delBtn.hidden = true;

  if (activeRoute === "favorites") {
    $("col-kicker").textContent = "FAVORITES";
    $("col-title").textContent = "즐겨찾는 노래";
    artBox.innerHTML = list[0] ? `<img src="${thumbUrl(list[0].youtubeId)}" alt="">` : "★";
  } else if (activeRoute === "playlist") {
    const pl = userPlaylists.find(p => p.id === activePlaylistId);
    $("col-kicker").textContent = "PLAYLIST";
    $("col-title").textContent = pl ? pl.name : "플레이리스트";
    artBox.innerHTML = list[0] ? `<img src="${thumbUrl(list[0].youtubeId)}" alt="">` : "♫";
    if (pl) {
      delBtn.hidden = false;
      delBtn.onclick = () => {
        userPlaylists = userPlaylists.filter(p => p.id !== pl.id);
        savePlaylists();
        renderSidebarPlaylists();
        navigateTo("home");
      };
    }
  } else {
    $("col-kicker").textContent = colMemberFilter === "all" ? "LIBRARY" : "ARTIST";
    $("col-title").textContent = colMemberFilter === "all" ? "모든 노래" : memberName(colMemberFilter);
    artBox.innerHTML = list[0] ? `<img src="${thumbUrl(list[0].youtubeId)}" alt="">` : "♪";
  }

  $("col-desc").textContent = `${list.length}곡`;

  $("col-play-btn").onclick = () => {
    if (!list.length) return;
    shuffleMode = false;
    $("dock-shuffle").classList.remove("active");
    playTrack(list[0], list, true, true);
  };
  $("col-shuffle-btn").onclick = () => {
    if (!list.length) return;
    shuffleMode = true;
    $("dock-shuffle").classList.add("active");
    const pick = list[Math.floor(Math.random() * list.length)];
    playTrack(pick, list, true, true);
  };

  renderCollectionTracks();
}

function buildTrackRow(it, listContext) {
  const row = document.createElement("div");
  row.className = "track-row" + (currentSong && currentSong.youtubeId === it.youtubeId ? " playing" : "");
  const has = it.lyrics.length > 0;
  const isFav = favorites.has(it.youtubeId);

  row.innerHTML = `
    <button class="track-main-btn">
      <img class="track-thumb" src="${thumbUrl(it.youtubeId)}" alt="" loading="lazy">
      <div class="track-titles">
        <div class="track-title-text">${escapeHtml(it.titleKo || it.titleJa)}</div>
        <div class="track-sub-text">${escapeHtml(memberName(it.member))}${it.titleKo && it.titleJa ? " · " + escapeHtml(it.titleJa) : ""}</div>
      </div>
    </button>
    <div class="track-artist-col">${escapeHtml(memberName(it.member))}</div>
    <div class="track-badge ${has ? "" : "none"}">${has ? "가사 있음" : "미등록"}</div>
    <div class="track-row-actions">
      <button class="row-icon-btn row-fav-btn" title="즐겨찾기">${isFav ? "★" : "☆"}</button>
      <button class="row-icon-btn row-pl-btn" title="플레이리스트에 추가">+</button>
    </div>
  `;

  row.querySelector(".track-main-btn").onclick = () => {
    playTrack(it, listContext, true, true);
  };
  row.querySelector(".row-fav-btn").onclick = e => {
    e.stopPropagation();
    if (favorites.has(it.youtubeId)) favorites.delete(it.youtubeId);
    else favorites.add(it.youtubeId);
    saveFavs();
    updateNowPlayingFavBtn();
    if (activeRoute === "collection") renderCollectionView();
    else renderHomeFeatured();
  };
  row.querySelector(".row-pl-btn").onclick = e => {
    e.stopPropagation();
    openAddToPlaylistModal(it.youtubeId);
  };
  return row;
}

function renderCollectionTracks() {
  const list = getCollectionSongs();
  const wrap = $("col-track-list");
  wrap.innerHTML = "";
  if (!list.length) {
    wrap.innerHTML = `<div class="empty-msg">표시할 노래가 없어요.</div>`;
    return;
  }
  list.forEach(it => wrap.appendChild(buildTrackRow(it, list)));
}

/* ================= 3. 아티스트 뷰 ================= */
function renderArtistsView() {
  $("artist-count-label").textContent = `${MEMBERS.length}명`;
  const grid = $("artists-grid");
  grid.innerHTML = "";
  MEMBERS.forEach(m => {
    const cnt = items.filter(x => x.member === m.id).length;
    const card = document.createElement("button");
    card.className = "artist-card";
    card.innerHTML = `
      <div class="artist-avatar">
        <span class="artist-initial">${escapeHtml(m.name.slice(0, 1))}</span>
      </div>
      <div style="font-weight:800;font-size:14px;">${escapeHtml(m.name)}</div>
      <div class="muted-label" style="margin-top:4px;">${cnt}곡</div>
    `;
    const avatarBox = card.querySelector(".artist-avatar");
    const initSpan = card.querySelector(".artist-initial");
    const img = document.createElement("img");
    img.src = `avatars/${m.id}.png`;
    img.alt = m.name;
    img.className = "artist-avatar-img";
    img.onload = () => { if (initSpan) initSpan.style.display = "none"; };
    img.onerror = function () {
      this.remove();
      if (initSpan) initSpan.style.display = "";
    };
    avatarBox.appendChild(img);
    card.onclick = () => {
      colMemberFilter = m.id;
      navigateTo("songs");
    };
    grid.appendChild(card);
  });
}

function updateStats() {
  $("stat-total").textContent = `${items.length}곡`;
  $("stat-ready").textContent = `${items.filter(x => x.lyrics.length > 0).length}곡`;
  $("stat-fav").textContent = `${favorites.size}곡`;
  $("stat-pl").textContent = `${userPlaylists.length}개`;
}

/* ================= 이벤트 바인딩 ================= */
document.querySelectorAll(".sb-nav-item[data-route], .m-tab[data-route]").forEach(btn => {
  btn.onclick = () => {
    if (btn.dataset.route === "songs") colMemberFilter = "all";
    navigateTo(btn.dataset.route);
  };
});

document.querySelectorAll("[data-jump]").forEach(btn => {
  btn.onclick = () => navigateTo(btn.dataset.jump);
});

$("sb-home-logo").onclick = () => navigateTo("home");
$("home-go-songs").onclick = () => { colMemberFilter = "all"; navigateTo("songs"); };
$("home-play-shuffle").onclick = () => {
  shuffleMode = true;
  $("dock-shuffle").classList.add("active");
  const pick = items[Math.floor(Math.random() * items.length)];
  playTrack(pick, items, true, true);
};
$("home-open-nowplaying").onclick = () => {
  if (!currentSong) {
    const first = items.find(x => x.lyrics.length > 0) || items[0];
    playTrack(first, items, false, true);
  } else {
    $("now-playing-sheet").hidden = false;
  }
};

$("new-playlist-btn").onclick = () => {
  const name = prompt("새 플레이리스트 이름을 입력하세요:");
  if (name) {
    const pl = createPlaylist(name);
    if (pl) navigateTo("playlist", pl.id);
  }
};
$("home-create-pl-btn").onclick = () => $("new-playlist-btn").click();

$("global-search").addEventListener("input", e => {
  globalQuery = e.target.value;
  $("global-search-clear").hidden = !globalQuery;
  if (activeRoute !== "songs" && activeRoute !== "favorites" && activeRoute !== "playlist") {
    colMemberFilter = "all";
    navigateTo("songs");
  } else {
    renderCollectionView();
  }
});
$("global-search-clear").onclick = () => {
  globalQuery = "";
  $("global-search").value = "";
  $("global-search-clear").hidden = true;
  if (activeRoute === "songs" || activeRoute === "favorites" || activeRoute === "playlist") {
    renderCollectionView();
  }
};

$("filter-only-lyrics").addEventListener("change", renderCollectionView);
$("filter-only-fav").addEventListener("change", renderCollectionView);

// 하단 도크 컨트롤러
$("dock-play").onclick = () => {
  if (!currentSong) {
    const first = items.find(x => x.lyrics.length > 0) || items[0];
    playTrack(first, items, true, false);
    return;
  }
  if (ytReady && ytPlayer) {
    if (isPlaying) ytPlayer.pauseVideo();
    else ytPlayer.playVideo();
  }
};
$("dock-prev").onclick = () => playStep(-1);
$("dock-next").onclick = () => playStep(1);
$("dock-shuffle").onclick = () => {
  shuffleMode = !shuffleMode;
  $("dock-shuffle").classList.toggle("active", shuffleMode);
};
$("dock-repeat").onclick = () => {
  repeatMode = repeatMode === "all" ? "one" : repeatMode === "one" ? "off" : "all";
  $("dock-repeat").textContent = repeatMode === "one" ? "🔂" : "🔁";
  $("dock-repeat").classList.toggle("active", repeatMode !== "off");
};
$("dock-seek").addEventListener("input", e => {
  if (!ytReady || !ytPlayer || typeof ytPlayer.getDuration !== "function") return;
  const dur = ytPlayer.getDuration() || 0;
  if (dur > 0) {
    ytPlayer.seekTo((Number(e.target.value) / 100) * dur, true);
  }
});
$("dock-vol").addEventListener("input", e => {
  if (ytReady && ytPlayer && typeof ytPlayer.setVolume === "function") {
    ytPlayer.setVolume(Number(e.target.value));
  }
});

$("dock-now-area").onclick = () => {
  if (!currentSong) {
    const first = items.find(x => x.lyrics.length > 0) || items[0];
    playTrack(first, items, false, true);
  } else {
    $("now-playing-sheet").hidden = !$("now-playing-sheet").hidden;
  }
};
$("dock-lyrics-btn").onclick = () => {
  if (!currentSong) {
    const first = items.find(x => x.lyrics.length > 0) || items[0];
    playTrack(first, items, false, true);
  } else {
    $("now-playing-sheet").hidden = !$("now-playing-sheet").hidden;
  }
};
$("np-close-btn").onclick = () => {
  $("now-playing-sheet").hidden = true;
};

$("np-fav-btn").onclick = () => {
  if (!currentSong) return;
  if (favorites.has(currentSong.youtubeId)) favorites.delete(currentSong.youtubeId);
  else favorites.add(currentSong.youtubeId);
  saveFavs();
  updateNowPlayingFavBtn();
  if (activeRoute === "collection") renderCollectionView();
  if (activeRoute === "home") renderHomeView();
};
$("np-add-pl-btn").onclick = () => {
  if (currentSong) openAddToPlaylistModal(currentSong.youtubeId);
};

$("dock-queue-btn").onclick = () => {
  $("queue-popover").hidden = !$("queue-popover").hidden;
};
$("queue-close-btn").onclick = () => {
  $("queue-popover").hidden = true;
};

$("pl-modal-close").onclick = () => {
  $("pl-modal-backdrop").hidden = true;
};
$("pl-modal-create-btn").onclick = () => {
  const pl = createPlaylist($("pl-modal-new-input").value);
  if (pl && modalTargetVideoId) {
    pl.videoIds.push(modalTargetVideoId);
    savePlaylists();
    $("pl-modal-backdrop").hidden = true;
    if (activeRoute === "home") renderHomeView();
  }
};

document.querySelectorAll(".vis-btn").forEach(btn => {
  btn.onclick = () => {
    btn.classList.toggle("active");
    $("lyrics-scroll").classList.toggle("hide-" + btn.dataset.show, !btn.classList.contains("active"));
  };
});
$("font-up").onclick = () => {
  fontScale = Math.min(1.45, +(fontScale + 0.1).toFixed(1));
  document.documentElement.style.setProperty("--font-scale", fontScale);
};
$("font-down").onclick = () => {
  fontScale = Math.max(0.85, +(fontScale - 0.1).toFixed(1));
  document.documentElement.style.setProperty("--font-scale", fontScale);
};

$("theme-btn").onclick = () => applyTheme(!document.body.classList.contains("dark"));
if ($("mobile-theme-btn")) $("mobile-theme-btn").onclick = () => applyTheme(!document.body.classList.contains("dark"));

window.addEventListener("online", updateNetworkState);
window.addEventListener("offline", updateNetworkState);

(function init() {
  applyTheme(localStorage.getItem(THEME_KEY) === "dark");
  const savedMember = localStorage.getItem(LAST_MEMBER_KEY);
  if (savedMember) applyMemberAccent(savedMember);
  updateNetworkState();
  renderSidebarPlaylists();
  $("dock-repeat").classList.add("active");
  navigateTo("home");

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
})();

/* ================= 곡 · 가사 등록 에디터 ================= */
function extractYouTubeId(rawInput) {
  const s = String(rawInput || "").trim();
  if (!s) return "";
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s.startsWith("http") ? s : "https://" + s);
    const host = u.hostname.replace(/^www\./, "");
    if (host === "youtu.be") {
      const seg = u.pathname.split("/").filter(Boolean)[0] || "";
      if (/^[a-zA-Z0-9_-]{11}$/.test(seg)) return seg;
    }
    if (host.endsWith("youtube.com")) {
      const vParam = u.searchParams.get("v");
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;
      const parts = u.pathname.split("/").filter(Boolean);
      if (parts.length >= 2 && ["shorts", "live", "embed", "v"].includes(parts[0])) {
        if (/^[a-zA-Z0-9_-]{11}$/.test(parts[1])) return parts[1];
      }
    }
  } catch (e) {}
  const m = s.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : "";
}

function parsePastedLyrics(rawText) {
  const cleaned = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = cleaned.split("\n").filter(line => !line.trim().startsWith("#"));
  const blocks = [];
  let cur = [];
  for (const line of lines) {
    if (line.trim() === "") {
      if (cur.length) {
        blocks.push(cur);
        cur = [];
      }
    } else {
      cur.push(line.trim());
    }
  }
  if (cur.length) blocks.push(cur);

  const result = [];
  for (const blk of blocks) {
    for (let i = 0; i < blk.length; i += 3) {
      const chunk = blk.slice(i, i + 3);
      result.push({
        ja: chunk[0] || "",
        ko: chunk[1] || "",
        tr: chunk[2] || ""
      });
    }
  }
  return result;
}

function renderEditorPreview(lyricsArr) {
  const box = $("ed-preview-list");
  if (!box) return;
  $("ed-preview-count").textContent = `${lyricsArr.length}소절`;
  if (!lyricsArr.length) {
    box.innerHTML = `<div class="empty-msg">가사를 붙여넣으면 소절 단위로 자동 정리됩니다.</div>`;
    return;
  }
  box.innerHTML = lyricsArr.map((l, idx) => `
    <div class="preview-item">
      <div class="preview-idx">#${idx + 1}</div>
      <div class="line-ja">${escapeHtml(l.ja || "")}</div>
      ${l.ko ? `<div class="line-ko">${escapeHtml(l.ko)}</div>` : ""}
      ${l.tr ? `<div class="line-tr">${escapeHtml(l.tr)}</div>` : ""}
    </div>
  `).join("");
}

function populateEditorSongs(memberFilter) {
  const sel = $("ed-song");
  if (!sel) return;
  const targetMember = String(memberFilter || "all").trim();
  const byMember = targetMember === "all"
    ? items
    : items.filter(it => String(it.member).trim() === targetMember);
  const unregisteredPool = byMember.filter(it => !Array.isArray(it.lyrics) || it.lyrics.length === 0);

  sel.innerHTML = "";
  if (!unregisteredPool.length) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "가사 미등록 곡이 없어요";
    sel.appendChild(opt);
    $("ed-vid-info").textContent = "videoId: -";
    $("ed-existing-info").textContent = "모든 곡에 가사가 등록되어 있습니다.";
    if (editorMode === "existing") {
      $("ed-raw-input").value = "";
      renderEditorPreview([]);
    }
    return;
  }

  unregisteredPool.forEach(it => {
    const opt = document.createElement("option");
    opt.value = it.youtubeId;
    opt.textContent = `[${memberName(it.member)}] ${it.titleKo || it.titleJa} (${it.youtubeId})`;
    sel.appendChild(opt);
  });
  sel.value = unregisteredPool[0].youtubeId;
  loadSelectedEditorSong();
}

function loadSelectedEditorSong() {
  const sel = $("ed-song");
  if (!sel || !sel.value) return;
  const vid = sel.value;
  $("ed-vid-info").textContent = `videoId: ${vid}`;
  $("ed-existing-info").textContent = customLyricsMap[vid] ? "상태: 이 기기에 저장됨" : "상태: 미등록";
  if (editorMode === "existing") {
    $("ed-raw-input").value = "";
    renderEditorPreview([]);
    $("ed-feedback").textContent = "";
  }
}

let editorMode = "new"; // "new" | "existing"
let editorInitialized = false;

function setEditorMode(mode) {
  editorMode = mode === "existing" ? "existing" : "new";
  const isNew = editorMode === "new";
  $("ed-mode-new-btn").classList.toggle("active", isNew);
  $("ed-mode-new-btn").setAttribute("aria-selected", String(isNew));
  $("ed-mode-existing-btn").classList.toggle("active", !isNew);
  $("ed-mode-existing-btn").setAttribute("aria-selected", String(!isNew));
  $("ed-panel-new").hidden = !isNew;
  $("ed-panel-existing").hidden = isNew;
  $("ed-apply-btn").textContent = isNew ? "새 곡 등록 (저장)" : "가사 등록 (저장)";
  $("ed-feedback").textContent = "";
  if (!isNew) {
    populateEditorSongs($("ed-member").value || "all");
  }
}

function updateNewUrlPreview() {
  const rawUrl = $("ed-new-url").value;
  const vid = extractYouTubeId(rawUrl);
  $("ed-new-vid-preview").textContent = vid ? `인식된 videoId: ${vid}` : "인식된 videoId: - (올바른 유튜브 링크를 입력하세요)";
  if (!vid) {
    $("ed-new-dup-info").textContent = "-";
    return;
  }
  const existing = items.find(x => x.youtubeId === vid);
  if (existing) {
    $("ed-new-dup-info").textContent = `이미 등록된 영상입니다: [${memberName(existing.member)}] ${existing.titleKo || existing.titleJa}`;
  } else {
    $("ed-new-dup-info").textContent = "신규 등록 가능한 영상입니다";
  }
}

function initEditorIfNeeded() {
  if (editorInitialized) {
    populateEditorSongs($("ed-member").value || "all");
    return;
  }
  editorInitialized = true;

  // Populate member selects (both New Song and Existing Song)
  const newMemberSel = $("ed-new-member");
  newMemberSel.innerHTML = "";
  MEMBERS.forEach(m => {
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = m.name;
    newMemberSel.appendChild(opt);
  });

  const mSel = $("ed-member");
  mSel.innerHTML = "";
  [{ id: "all", name: "전체 멤버" }, ...MEMBERS].forEach(m => {
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = m.name;
    mSel.appendChild(opt);
  });

  mSel.value = "all";
  populateEditorSongs("all");
  setEditorMode("new");

  $("ed-mode-new-btn").addEventListener("click", () => setEditorMode("new"));
  $("ed-mode-existing-btn").addEventListener("click", () => setEditorMode("existing"));

  $("ed-new-url").addEventListener("input", updateNewUrlPreview);
  $("ed-new-url").addEventListener("change", updateNewUrlPreview);

  mSel.addEventListener("change", () => populateEditorSongs(mSel.value));
  $("ed-song").addEventListener("change", loadSelectedEditorSong);

  const syncEditorInput = () => {
    const parsed = parsePastedLyrics($("ed-raw-input").value);
    renderEditorPreview(parsed);
    $("ed-status-badge").textContent = parsed.length ? `${parsed.length}소절 인식` : "대기 중";
  };
  ["input", "change", "keyup", "blur"].forEach(ev => $("ed-raw-input").addEventListener(ev, syncEditorInput));
  $("ed-raw-input").addEventListener("paste", () => {
    syncEditorInput();
    setTimeout(syncEditorInput, 30);
  });

  $("ed-apply-btn").addEventListener("click", () => {
    if (editorMode === "new") {
      const memberId = $("ed-new-member").value;
      const rawTitle = $("ed-new-title").value.trim();
      const vid = extractYouTubeId($("ed-new-url").value);
      const parsed = parsePastedLyrics($("ed-raw-input").value);

      if (!memberId) {
        $("ed-feedback").textContent = "멤버를 선택해 주세요.";
        return;
      }
      if (!rawTitle) {
        $("ed-feedback").textContent = "곡 이름을 입력해 주세요.";
        return;
      }
      if (!vid) {
        $("ed-feedback").textContent = "올바른 유튜브 영상 링크(또는 11자리 영상 ID)를 입력해 주세요.";
        return;
      }

      const mLabel = memberName(memberId);
      const fullTitle = rawTitle.includes(mLabel) ? rawTitle : `${rawTitle} - ${mLabel} Cover`;
      const newVideoObj = { videoId: vid, member: memberId, title: fullTitle };

      // Save to customVideosList
      const existCustomIdx = customVideosList.findIndex(v => v.videoId === vid);
      if (existCustomIdx >= 0) {
        customVideosList[existCustomIdx] = newVideoObj;
      } else {
        customVideosList.unshift(newVideoObj);
      }
      saveCustomVideosList();

      // Save lyrics if provided
      if (parsed.length > 0) {
        customLyricsMap[vid] = { lyrics: parsed };
        saveCustomLyricsMap();
      }

      // Add or update in runtime `items` and `playQueue`
      const built = buildSongItem(newVideoObj);
      const existItemIdx = items.findIndex(x => x.youtubeId === vid);
      if (existItemIdx >= 0) {
        items[existItemIdx] = built;
      } else {
        items.unshift(built);
      }
      if (!playQueue.some(x => x.youtubeId === vid)) {
        playQueue.unshift(built);
      }

      populateEditorSongs($("ed-member").value || "all");
      $("ed-new-title").value = "";
      $("ed-new-url").value = "";
      $("ed-raw-input").value = "";
      updateNewUrlPreview();
      renderEditorPreview([]);
      $("ed-status-badge").textContent = "새 곡 등록 완료";
      $("ed-feedback").textContent = parsed.length
        ? `[${mLabel}] '${rawTitle}' 곡과 가사(${parsed.length}소절)가 등록되었습니다!`
        : `[${mLabel}] '${rawTitle}' 곡이 등록되었습니다! (가사는 나중에 '기존 곡 가사 등록'에서 추가할 수 있어요)`;
      return;
    }

    // Existing song lyrics registration
    const vid = $("ed-song").value;
    if (!vid) return;
    const parsed = parsePastedLyrics($("ed-raw-input").value);
    if (!parsed.length) {
      $("ed-feedback").textContent = "등록할 가사 줄이 없습니다. 가사를 붙여넣어 주세요.";
      return;
    }
    customLyricsMap[vid] = { lyrics: parsed };
    saveCustomLyricsMap();

    const targetItem = items.find(x => x.youtubeId === vid);
    if (targetItem) {
      targetItem.lyrics = parsed;
      if (currentSong && currentSong.youtubeId === vid) {
        currentSong.lyrics = parsed;
        renderLyrics();
      }
    }
    populateEditorSongs($("ed-member").value || "all");
    $("ed-status-badge").textContent = "가사 등록 완료";
    $("ed-feedback").textContent = `${parsed.length}소절이 저장되었습니다! 다른 기기에도 반영하려면 다운로드 또는 백업 내보내기를 사용해 주세요.`;
  });

  $("ed-clear-btn").addEventListener("click", () => {
    $("ed-new-title").value = "";
    $("ed-new-url").value = "";
    $("ed-raw-input").value = "";
    updateNewUrlPreview();
    renderEditorPreview([]);
    $("ed-status-badge").textContent = "입력 비움";
    $("ed-feedback").textContent = "";
  });

  $("ed-download-videos-btn").addEventListener("click", () => {
    const mergedMap = new Map();
    customVideosList.forEach(v => { if (v && v.videoId) mergedMap.set(v.videoId, v); });
    VIDEOS.forEach(v => { if (v && v.videoId && !mergedMap.has(v.videoId)) mergedMap.set(v.videoId, v); });
    const jsContent = "const VIDEOS = " + JSON.stringify([...mergedMap.values()], null, 2) + ";\n";
    const blob = new Blob([jsContent], { type: "application/javascript;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "videos.js";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    $("ed-feedback").textContent = "videos.js 다운로드 완료! data/videos.js에 덮어써서 GitHub에 업로드하세요.";
  });

  $("ed-download-btn").addEventListener("click", () => {
    const mergedObj = {};
    if (typeof SONGS_DATA !== "undefined") {
      Object.keys(SONGS_DATA).forEach(k => { mergedObj[k] = SONGS_DATA[k]; });
    }
    Object.keys(customLyricsMap).forEach(k => {
      mergedObj[k] = { ...(mergedObj[k] || {}), lyrics: customLyricsMap[k].lyrics };
    });
    const jsContent = "const SONGS_DATA = " + JSON.stringify(mergedObj, null, 2) + ";\n";
    const blob = new Blob([jsContent], { type: "application/javascript;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "songs_data.js";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    $("ed-feedback").textContent = "songs_data.js 다운로드 완료! data/songs_data.js에 덮어써서 GitHub에 업로드하세요.";
  });

  $("ed-export-json-btn").addEventListener("click", () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      customVideos: customVideosList,
      customLyrics: customLyricsMap,
      playlists: userPlaylists
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "stelloke_backup.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    $("ed-feedback").textContent = "stelloke_backup.json 백업 파일이 다운로드되었습니다.";
  });

  $("ed-import-json-btn").addEventListener("click", () => $("ed-import-file").click());
  $("ed-import-file").addEventListener("change", e => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || "{}"));
        let videoCount = 0;
        if (Array.isArray(data.customVideos)) {
          data.customVideos.forEach(v => {
            if (v && v.videoId && v.member && v.title) {
              const idx = customVideosList.findIndex(x => x.videoId === v.videoId);
              if (idx >= 0) customVideosList[idx] = v;
              else customVideosList.unshift(v);
              const built = buildSongItem(v);
              const itemIdx = items.findIndex(x => x.youtubeId === v.videoId);
              if (itemIdx >= 0) items[itemIdx] = built;
              else items.unshift(built);
              if (!playQueue.some(x => x.youtubeId === v.videoId)) playQueue.unshift(built);
              videoCount++;
            }
          });
          saveCustomVideosList();
        }
        const incoming = data.customLyrics && typeof data.customLyrics === "object" ? data.customLyrics : data;
        let count = 0;
        Object.keys(incoming).forEach(vid => {
          if (incoming[vid] && Array.isArray(incoming[vid].lyrics)) {
            customLyricsMap[vid] = { lyrics: incoming[vid].lyrics };
            const it = items.find(x => x.youtubeId === vid);
            if (it) it.lyrics = incoming[vid].lyrics;
            count++;
          }
        });
        if (Array.isArray(data.playlists)) {
          userPlaylists = data.playlists;
          savePlaylists();
          renderSidebarPlaylists();
        }
        saveCustomLyricsMap();
        populateEditorSongs($("ed-member").value || "all");
        $("ed-feedback").textContent = `새 곡 ${videoCount}곡, 가사 ${count}곡 및 플레이리스트 백업을 불러왔습니다!`;
      } catch (err) {
        $("ed-feedback").textContent = "올바른 JSON 백업 파일이 아닙니다.";
      }
      e.target.value = "";
    };
    reader.readAsText(file, "utf-8");
  });
}
