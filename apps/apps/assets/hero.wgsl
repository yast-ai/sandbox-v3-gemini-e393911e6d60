struct Uniforms {
    time: f32,
    resolution: vec2f,
    darkMode: f32,
}

@group(0) @binding(0) var<uniform> u: Uniforms;

fn bayer4(p: vec2i) -> f32 {
    let x = p.x & 3;
    let y = p.y & 3;
    let idx = y * 4 + x;
    var m = array<f32, 16>(
         0.0,  8.0,  2.0, 10.0,
        12.0,  4.0, 14.0,  6.0,
         3.0, 11.0,  1.0,  9.0,
        15.0,  7.0, 13.0,  5.0
    );
    return (m[idx] + 0.5) / 16.0;
}

fn waveHeight(x: f32, t: f32, freq: f32, speed: f32, phase: f32) -> f32 {
    return sin(x * freq + t * speed + phase) * 0.5
         + sin(x * (freq * 1.93) - t * (speed * 0.65) + phase * 1.7) * 0.28
         + cos(x * (freq * 0.52) + t * (speed * 0.35)) * 0.22;
}

@fragment
fn main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
    let res = max(u.resolution, vec2f(1.0, 1.0));
    let uv = vec2f(pixel.x / res.x, 1.0 - pixel.y / res.y);
    let t = u.time * 0.55;

    let cell = vec2i(floor(pixel.xy / 3.0));
    let threshold = bayer4(cell);

    // Architectural gentle rise toward the right horizon for asymmetric visual balance
    let rightLift = smoothstep(0.25, 1.0, uv.x) * 0.16;

    let w1 = 0.24 + rightLift * 0.8 + 0.055 * waveHeight(uv.x, t, 4.2, 0.75, 0.2);
    let w2 = 0.42 + rightLift * 0.9 + 0.048 * waveHeight(uv.x, t, 3.1, -0.55, 1.8);
    let w3 = 0.62 + rightLift * 0.7 + 0.042 * waveHeight(uv.x, t, 2.4, 0.42, 3.4);

    let focal = 1.0 - smoothstep(0.0, 0.88, length((uv - vec2f(0.80, 0.52)) * vec2f(0.85, 1.25)));

    let band1 = smoothstep(w1 - 0.14, w1 + 0.02, uv.y);
    let band2 = smoothstep(w2 - 0.16, w2 + 0.02, uv.y);
    let band3 = smoothstep(w3 - 0.18, w3 + 0.03, uv.y);

    let density1 = (1.0 - band1) * 0.94;
    let density2 = (1.0 - band2) * 0.58;
    let density3 = (1.0 - band3) * 0.30;
    let field = clamp(density1 * 0.62 + density2 * 0.42 + density3 * 0.25 + focal * 0.22, 0.0, 1.0);

    let dithered = step(threshold, field * 0.90);
    let softField = mix(field * 0.52, dithered * 0.80, 0.62);

    let crest1 = smoothstep(0.0065, 0.0, abs(uv.y - w1)) * 0.65;
    let crest2 = smoothstep(0.005, 0.0, abs(uv.y - w2)) * 0.42;
    let crest3 = smoothstep(0.004, 0.0, abs(uv.y - w3)) * 0.26;
    let crests = clamp(crest1 + crest2 + crest3, 0.0, 0.84);

    let topFade = smoothstep(1.0, 0.76, uv.y);
    let bottomFade = smoothstep(0.0, 0.05, uv.y);
    let mask = topFade * bottomFade;

    let isDark = clamp(u.darkMode, 0.0, 1.0);

    let lightPrimary = vec3f(0.043, 0.361, 1.0);
    let lightMid = vec3f(0.24, 0.50, 0.97);
    let lightCrest = vec3f(0.85, 0.28, 0.12);

    let darkPrimary = vec3f(0.20, 0.46, 0.96);
    let darkMid = vec3f(0.10, 0.22, 0.46);
    let darkCrest = vec3f(0.45, 0.70, 1.0);

    let baseCol = mix(
        mix(lightMid, lightPrimary, density1),
        mix(darkMid, darkPrimary, density1),
        isDark
    );
    let crestCol = mix(lightCrest, darkCrest, isDark);

    let alphaLight = clamp((softField * 0.24 + crests * 0.26) * mask, 0.0, 0.38);
    let alphaDark = clamp((softField * 0.32 + crests * 0.28) * mask, 0.0, 0.46);
    let alpha = mix(alphaLight, alphaDark, isDark);

    let color = mix(baseCol, crestCol, clamp(crest1 * 0.75, 0.0, 1.0));
    return vec4f(color * alpha, alpha);
}
