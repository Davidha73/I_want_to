/**
 * I want to — Built-in Countdown Timer Module
 * Runs a live top-bar countdown with pause/resume, cancel, and a gentle chime.
 */
(function () {
  "use strict";

  var remainingSec = 0;
  var totalMinutes = 0;
  var running = false;
  var intervalId = null;
  var onDoneCallback = null;

  function formatTime(sec) {
    var s = Math.max(0, Math.floor(sec));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var r = s % 60;
    var mm = String(m).padStart(2, "0");
    var ss = String(r).padStart(2, "0");
    return h > 0 ? h + ":" + mm + ":" + ss : mm + ":" + ss;
  }

  function playChime() {
    try {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        return;
      }
      var ctx = new AudioCtx();
      [523.25, 659.25, 783.99].forEach(function (freq, idx) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.22);
        gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + idx * 0.22 + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.22 + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + idx * 0.22);
        osc.stop(ctx.currentTime + idx * 0.22 + 0.6);
      });
    } catch (_err) {
      // Ignore audio errors if blocked
    }
  }

  function stopInterval() {
    if (intervalId) {
      window.clearInterval(intervalId);
      intervalId = null;
    }
  }

  function render() {
    var pill = document.getElementById("timer-pill");
    var timeEl = document.getElementById("timer-time");
    var pauseBtn = document.getElementById("timer-pause-btn");
    if (!pill || !timeEl || !pauseBtn) {
      return;
    }
    if (remainingSec <= 0 && !pill.classList.contains("is-done")) {
      pill.hidden = true;
      return;
    }
    pill.hidden = false;
    timeEl.textContent = formatTime(remainingSec);
    pauseBtn.setAttribute("aria-label", running ? "Pause timer" : "Resume timer");
    pauseBtn.title = running ? "Pause" : "Resume";
    pauseBtn.innerHTML = "";
    if (window.Icons) {
      pauseBtn.appendChild(window.Icons.createEl(running ? "pause" : "play_arrow"));
    } else {
      pauseBtn.textContent = running ? "Pause" : "Resume";
    }
  }

  function tick() {
    if (!running) {
      return;
    }
    remainingSec -= 1;
    if (remainingSec <= 0) {
      remainingSec = 0;
      running = false;
      stopInterval();
      var pill = document.getElementById("timer-pill");
      if (pill) {
        pill.classList.add("is-done");
      }
      render();
      playChime();
      if (typeof onDoneCallback === "function") {
        onDoneCallback(totalMinutes);
      }
      window.setTimeout(function () {
        if (remainingSec <= 0 && pill) {
          pill.classList.remove("is-done");
          pill.hidden = true;
        }
      }, 6000);
      return;
    }
    render();
  }

  function bindButtons() {
    var pauseBtn = document.getElementById("timer-pause-btn");
    var cancelBtn = document.getElementById("timer-cancel-btn");
    if (pauseBtn && !pauseBtn.dataset.bound) {
      pauseBtn.dataset.bound = "true";
      pauseBtn.addEventListener("click", function (event) {
        event.stopPropagation();
        if (remainingSec <= 0) {
          return;
        }
        running = !running;
        render();
      });
    }
    if (cancelBtn && !cancelBtn.dataset.bound) {
      cancelBtn.dataset.bound = "true";
      cancelBtn.addEventListener("click", function (event) {
        event.stopPropagation();
        cancel();
      });
    }
  }

  function cancel() {
    stopInterval();
    running = false;
    remainingSec = 0;
    var pill = document.getElementById("timer-pill");
    if (pill) {
      pill.classList.remove("is-done");
      pill.hidden = true;
    }
  }

  function start(minutes, onDone) {
    bindButtons();
    stopInterval();
    var mins = Math.max(1, Number(minutes) || 1);
    totalMinutes = mins;
    remainingSec = Math.round(mins * 60);
    running = true;
    onDoneCallback = onDone;
    var pill = document.getElementById("timer-pill");
    if (pill) {
      pill.classList.remove("is-done");
    }
    render();
    intervalId = window.setInterval(tick, 1000);
  }

  window.AppTimer = {
    start: start,
    cancel: cancel
  };
})();
