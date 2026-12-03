# 이로운 밥상 배경 음악: 직접 합성 (외부 음원 없음 → 저작권 문제 없음)
# 실행: python3 scripts/make-bgm.py → /tmp/bgm/bgm.wav, 그다음 ffmpeg -i /tmp/bgm/bgm.wav -ac 1 -c:a libmp3lame -b:a 80k worker/public/sounds/bgm.mp3
# 72BPM, F장조, 16마디 반복. 부드러운 전자피아노 + 따뜻한 패드 + 낮은 베이스, 끝과 처음이 이어지도록 원형으로 합성.
import numpy as np, wave
SR = 44100; BPM = 72; BEAT = 60 / BPM; BAR = 4 * BEAT; BARS = 16
L = int(round(SR * BAR * BARS))
out = np.zeros((2, L))
rng = np.random.default_rng(7)
def hz(m): return 440 * 2 ** ((m - 69) / 12)
N = {"C":0,"Db":1,"D":2,"Eb":3,"E":4,"F":5,"Gb":6,"G":7,"Ab":8,"A":9,"Bb":10,"B":11}
def chord(root, kinds): return [N[root] + k for k in kinds]
MAJ7=[0,4,7,11]; MIN7=[0,3,7,10]; DOM7=[0,4,7,10]; SUS=[0,5,7,10]; SIX=[0,4,7,9]; MIN6=[0,3,7,9]
prog = [("F",MAJ7),("A",MIN7),("Bb",MAJ7),("C",SIX),("D",MIN7),("A",MIN7),("G",MIN7),("C",SUS),
        ("F",MAJ7),("A",MIN7),("Bb",MAJ7),("Bb",MIN6),("A",MIN7),("D",MIN7),("G",MIN7),("C",DOM7)]
def add(sig, start_s, pan=0.0):
    i0 = int(round(start_s * SR)) % L
    idx = (np.arange(len(sig)) + i0) % L   # 원형: 끝을 넘는 소리는 처음으로
    l = np.cos((pan + 1) * np.pi / 4); r = np.sin((pan + 1) * np.pi / 4)
    np.add.at(out[0], idx, sig * l); np.add.at(out[1], idx, sig * r)
def epiano(f, dur, vel):
    n = int(SR * (dur + 2.5)); t = np.arange(n) / SR
    env = np.exp(-t * 1.6) * np.minimum(1, t / 0.004)
    rel = np.where(t > dur, np.exp(-(t - dur) * 5), 1)
    trem = 1 + 0.06 * np.sin(2 * np.pi * 4.5 * t)
    tone = (np.sin(2*np.pi*f*t) + 0.35*np.sin(2*np.pi*2*f*t)*np.exp(-t*4) + 0.12*np.sin(2*np.pi*3*f*t)*np.exp(-t*7)
            + 0.08*np.sin(2*np.pi*7.01*f*t)*np.exp(-t*30))  # 짧은 종소리 기운
    return tone * env * rel * trem * vel
def pad(freqs, dur):
    n = int(SR * (dur + 2.0)); t = np.arange(n) / SR
    att = np.minimum(1, t / 1.2); rel = np.where(t > dur, np.exp(-(t - dur) * 1.8), 1)
    s = sum(np.sin(2*np.pi*f*t) + 0.5*np.sin(2*np.pi*f*1.003*t + 1) + 0.15*np.sin(2*np.pi*2*f*t) for f in freqs)
    return s * att * rel * 0.05
def bass(f, dur):
    n = int(SR * (dur + 1.0)); t = np.arange(n) / SR
    env = np.minimum(1, t / 0.02) * np.exp(-t * 1.2) * np.where(t > dur, np.exp(-(t - dur) * 6), 1)
    return (np.sin(2*np.pi*f*t) + 0.2*np.sin(2*np.pi*2*f*t)) * env * 0.28
prev = 77  # F5 근처에서 시작
for b, (root, kinds) in enumerate(prog):
    t0 = b * BAR
    tones = chord(root, kinds)
    # 패드: 3~4옥타브 화음
    add(pad([hz(48 + (x % 12) + (12 if (x % 12) < 5 else 0)) for x in tones], BAR * 0.98), t0, 0)
    # 베이스: 1·3박
    rm = 36 + N[root] if N[root] >= 4 else 48 + N[root]
    add(bass(hz(rm), BEAT * 1.8), t0, 0); add(bass(hz(rm + 7 if b % 2 else rm), BEAT * 1.6), t0 + 2 * BEAT, 0)
    # 전자피아노 분산화음: 8분음표 부드럽게
    voicing = sorted(60 + ((x - 0) % 12) for x in tones)
    pattern = [0, 2, 1, 3, 2, 1, 3, 2] if b % 2 == 0 else [0, 1, 2, 3, 1, 2, 3, 1]
    for k, p in enumerate(pattern):
        add(epiano(hz(voicing[p]), BEAT * 0.9, 0.10 if k % 2 else 0.13), t0 + k * BEAT / 2 + rng.uniform(0, 0.012), -0.35 + 0.1 * p)
    # 선율: 마디마다 2~3음, 화음음 중 이전 음과 가까운 것 (부드럽게 걷는 선율)
    cands = [m for m in range(70, 86) if (m % 12) in [x % 12 for x in tones]]
    times = [0, 1.5, 3] if b % 4 != 3 else [0, 2]
    for j, bt in enumerate(times):
        m = min(cands, key=lambda c: abs(c - prev) + (0 if c != prev else 3) + rng.uniform(0, 2))
        prev = m
        dur = (times[j + 1] - bt) * BEAT if j + 1 < len(times) else (4 - bt) * BEAT
        add(epiano(hz(m), dur * 0.95, 0.16), t0 + bt * BEAT + rng.uniform(0, 0.015), 0.25)
# 잔향: 원형 컨볼루션 (반복 이음매 없음)
ir_n = int(SR * 2.4); t = np.arange(ir_n) / SR
for ch in range(2):
    ir = rng.standard_normal(ir_n) * np.exp(-t * 2.6) * 0.012; ir[0] = 1.0
    IR = np.zeros(L); IR[:ir_n] = ir
    out[ch] = np.real(np.fft.ifft(np.fft.fft(out[ch]) * np.fft.fft(IR)))
# 아주 부드러운 고음 줄이기 (1극 저역통과, 원형으로 두 번 돌려 이음매 없게)
a = np.exp(-2 * np.pi * 6000 / SR)
for ch in range(2):
    y = out[ch].copy(); z = 0.0
    for _ in range(2):
        for i in range(L): z = (1 - a) * y[i] + a * z; y[i] = z
    out[ch] = y
out /= np.max(np.abs(out)) / 0.55
pcm = (out.T * 32767).astype(np.int16)
with wave.open((__import__("os").makedirs("/tmp/bgm", exist_ok=True) or "/tmp/bgm/bgm.wav"), "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print("seconds", L / SR)
