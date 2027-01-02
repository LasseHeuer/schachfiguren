(globalThis.LichessFigurensetsWhenAllowed ?? (start => start()))(() => {
(() => {
  const roundPieceSets = new Set(["system_rund", "system_rund_2", "system_rund_3", "system_rund_4"]);
  const captureStyles = Object.freeze({
    reveal: "Freilegen", depth: "Aus der Tiefe", fold: "Aufklappen", outline: "Kontur zuerst",
    drop: "Abperlen", ring: "Feldring", swirl: "Wirbel", blinds: "Jalousie",
    mosaic: "Mosaik", wave: "Welle", off: "Aus"
  });
  // Built-in profile from the 2027-01-01 export. Never seed storage on install or update.
  const defaults = Object.freeze({
    enabled: true,
    pieceSet: "system_rund_4",
    captureStyle: "reveal",
    complexPawn: true,
    boardLightLight: "oklch(0.8950392819 0.0167676465 301.1914565362)",
    boardGapLight: "oklch(0.845 0 0)",
    boardDarkLight: "oklch(0.885873322 0.0097293256 140.5143546829)",
    monochromeBoard: false,
    squareOutline: false,
    boardBevelEnabled: true,
    boardFieldShape: "round",
    boardBevelPercent: 40,
    boardRoundPercent: 99,
    boardScalePercent: 83,
    boardVerticalOffset: 0,
    boardTopGapPercent: 7,
    zenBoardUpPercent: 2,
    zenMaterialScalePercent: 125,
    zenBackgroundEnabled: false,
    zenBackgroundTintPercent: 5,
    zenClockFontSizePx: 27,
    zenClockMarginPx: 0,
    zenClockLineThicknessPx: 4,
    zenClockLineGapPx: 11,
    zenClockBlinkFrequency: 1,
    zenClockWarningThresholdPercent: 20,
    zenClockActiveEndSizePercent: 3,
    zenClockActiveEndBlendPercent: 27,
    zenClockShowTimeOnlyWhenLow: true,
    lastMoveLight: "oklch(0.8995751716 0.0137046779 134.9026614921)",
    lastMoveLineWidthPercent: 0.4,
    lastMoveLineOpacityPercent: 20,
    selectedLight: "oklch(1 0 0)",
    checkSquareLight: "oklch(0.6875468257 0.1419550249 21.4565765629)",
    engineArrowLight: "oklch(0.409120004 0 0)",
    engineArrowOutlineEnabled: true,
    engineArrowOpacity: 100,
    engineArrowOutlineWidthPercent: 3.5,
    engineArrowShaftWidthPercent: 18,
    engineArrowHeadSizePercent: 90,
    engineArrowStartOffsetPercent: 34,
    engineArrowEndOffsetPercent: 2,
    userArrowMode: "rightClickPreview",
    previewRewindOverlapPercent: 55,
    userArrowWidthPercent: 4,
    userArrowOpacity: 40,
    userArrowCornerRadiusPercent: 60,
    routeColorVariationPercent: 18,
    previewNumberSizePercent: 100,
    zenPreviewShiftPercent: 30,
    zenPreviewSlideMs: 360,
    previewMovePauseMs: 180,
    zenPreviewSlideCurve: [.36, 0, .64, -90],
    zenPreviewFadeMs: 500,
    previewSnapshotWidthPx: 96,
    previewSnapshotSpeed: 1,
    previewSnapshotHoverScale: 1.2,
    userArrowDashLengthPercent: 6,
    userArrowDashGapPercent: 11,
    userArrowDashed: true,
    soundSettings: {
      berserk: { source: "website", volume: 76 },
      capture: {
        patch: {
          duration: 240,
          enabled: true,
          linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
          noise: "white",
          points: {
            high: [[0, 440], [0.07431077364999865, 73], [1, 36]],
            level: [[0, 0], [0.025, 100], [0.12, 39], [0.2088608750544345, 70], [0.4697233634157843, 28], [1, 0]],
            low: [[0, 12800], [0.09353220774491518, 269], [0.2088608750544345, 1785], [1, 210]],
            mix: [[0, 15], [0.07980260837768795, 62], [0.2088608750544345, 28], [0.3351732494633445, 87], [0.7388235913206641, 68], [1, 78]],
            pan: [[0, 0], [1, -24]],
            pitch: [[0, 525], [0.09, 195], [0.20611497023859388, 190], [0.36, 130], [1, 89]]
          },
          preset: "impact",
          sync: false,
          tone: "sine",
          variants: {
            tick: {
              duration: 240,
              enabled: true,
              linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
              noise: "pink",
              points: {
                high: [[0, 330], [1, 330]],
                level: [[0, 0], [0.05, 96], [0.25, 32], [0.65, 6], [1, 0]],
                low: [[0, 7400], [0.36, 1910], [1, 800]],
                mix: [[0, 67], [1, 67]],
                pan: [[0, 0], [1, 0]],
                pitch: [[0, 1210], [0.16, 850], [1, 726]]
              },
              preset: "tick",
              sync: false,
              tone: "sine",
              volume: 58
            }
          },
          volume: 43
        },
        previousSource: "custom:set down.wav",
        source: "synth",
        volume: 34
      },
      check: { source: "custom:takes.wav", volume: 67 },
      checkmate: { source: "custom:death.wav", volume: 32 },
      confirmation: { source: "website", volume: 72 },
      defeat: { source: "custom:loss_02.wav", volume: 47 },
      draw: {
        patch: {
          duration: 788,
          enabled: true,
          linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
          noise: "brown",
          points: {
            high: [[0, 130], [0.23357416897304836, 731], [1, 130]],
            level: [[0, 0], [0.08804036046922188, 76], [0.4505018791288517, 42], [1, 0]],
            low: [[0, 15000], [0.7113643925862095, 519], [1, 1400]],
            mix: [[0, 100], [0.8514063412663387, 92], [1, 100]],
            pan: [[0, 0], [0.582306113361459, -44], [1, 0]],
            pitch: [[0, 659], [0.2692711323470408, 525], [0.543863245171626, 692], [1, 258]]
          },
          preset: "chime",
          sync: false,
          tone: "bell",
          variants: {},
          volume: 40
        },
        previousSource: "pack:futuristic",
        source: "synth",
        volume: 80
      },
      drop: {
        patch: {
          duration: 180,
          enabled: true,
          linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
          noise: "brown",
          points: {
            high: [[0, 130], [0.21984459470182918, 500], [1, 130]],
            level: [[0, 0], [0.025, 95], [0.1429587830341389, 42], [0.5466090997954505, 35], [1, 0]],
            low: [[0, 15000], [0.32, 4900], [1, 1400]],
            mix: [[0, 100], [0.7443154511443615, 93], [1, 100]],
            pan: [[0, -32], [1, 20]],
            pitch: [[0, 659], [0.4697233634157843, 673], [1, 647]]
          },
          preset: "chime",
          sync: false,
          tone: "bell",
          variants: {
            wood: {
              duration: 180,
              enabled: true,
              linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
              noise: "brown",
              points: {
                high: [[0, 95], [1, 95]],
                level: [[0, 0], [0.035, 98], [0.13, 61], [0.36, 27], [1, 0]],
                low: [[0, 8700], [0.14, 2350], [1, 480]],
                mix: [[0, 12], [0.09, 48], [0.27, 78], [1, 50]],
                pan: [[0, 0], [1, 0]],
                pitch: [[0, 620], [0.07, 340], [0.28, 265], [1, 241]]
              },
              preset: "wood",
              sync: false,
              tone: "sine",
              volume: 50
            }
          },
          volume: 50
        },
        source: "synth"
      },
      error: { source: "website", volume: 58 },
      explosion: { source: "website", volume: 26 },
      genericnotify: { source: "custom:magic.wav", volume: 30 },
      hover: {
        patch: {
          duration: 514,
          enabled: true,
          linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
          noise: "pink",
          points: {
            high: [[0, 165], [0.4038212964914968, 2685], [1, 5576]],
            level: [[0, 0], [0.4559937891445652, 44], [1, 0]],
            low: [[0, 505], [0.18414760623182866, 336], [0.5246417608846933, 2557], [1, 196]],
            mix: [[0, 0], [0.4395182598654892, 20], [1, 0]],
            pan: [[0, -55], [1, 55]],
            pitch: [[0, 120], [0.4669774084079276, 244], [1, 64]]
          },
          preset: "air",
          sync: false,
          tone: "sine",
          variants: {
            chime: {
              duration: 1264,
              enabled: true,
              linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
              noise: "brown",
              points: {
                high: [[0, 130], [1, 130]],
                level: [[0, 0], [0.025, 95], [0.21, 60], [0.55, 27], [1, 0]],
                low: [[0, 15000], [0.32, 4900], [1, 1400]],
                mix: [[0, 100], [1, 100]],
                pan: [[0, 0], [1, 0]],
                pitch: [[0, 659], [1, 659]]
              },
              preset: "chime",
              sync: true,
              tone: "bell",
              volume: 18
            },
            double: {
              duration: 1264,
              enabled: true,
              linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
              noise: "brown",
              points: {
                high: [[0, 120], [1, 120]],
                level: [[0, 0], [0.025, 85], [0.16, 18], [0.36, 0], [0.39, 98], [0.56, 32], [1, 0]],
                low: [[0, 6800], [0.28, 900], [0.39, 6600], [1, 620]],
                mix: [[0, 54], [1, 54]],
                pan: [[0, -16], [0.29, -16], [0.42, 16], [1, 16]],
                pitch: [[0, 630], [0.09, 424], [0.36, 400], [0.39, 488], [0.5, 283], [1, 259]]
              },
              preset: "double",
              sync: true,
              tone: "sine",
              volume: 18
            },
            impact: {
              duration: 340,
              enabled: true,
              linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
              noise: "white",
              points: {
                high: [[0, 440], [0.09, 75], [1, 36]],
                level: [[0, 0], [0.025, 100], [0.12, 39], [0.2, 78], [0.41, 28], [1, 0]],
                low: [[0, 12800], [0.12, 1300], [0.2, 3600], [1, 210]],
                mix: [[0, 15], [0.09, 62], [0.2, 41], [0.35, 83], [1, 92]],
                pan: [[0, 0], [1, 0]],
                pitch: [[0, 525], [0.09, 195], [0.2, 245], [0.36, 130], [1, 89]]
              },
              preset: "impact",
              sync: true,
              tone: "sine",
              volume: 23
            },
            shimmer: {
              duration: 1264,
              enabled: true,
              linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
              noise: "pink",
              points: {
                high: [[0, 3666], [0.244557863524435, 652], [1, 6666]],
                level: [[0, 0], [0.1100077370239911, 17], [0.37087018774132885, 4], [0.8871033046403313, 0], [1, 0]],
                low: [[0, 18000], [0.19787723069506397, 18000], [1, 18000]],
                mix: [[0, 100], [0.21984459470182918, 98], [1, 100]],
                pan: [[0, -22], [0.464231503592087, 6], [1, 0]],
                pitch: [[0, 1807], [0.26377929761935154, 1880], [1, 1737]]
              },
              preset: "shimmer",
              sync: true,
              tone: "bell",
              volume: 18
            },
            sparkle: {
              duration: 1264,
              enabled: true,
              linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
              noise: "white",
              points: {
                high: [[0, 780], [0.1868935110476693, 3666], [1, 20]],
                level: [[0, 0], [0.3900916218362454, 85], [0.996, 0], [1, 0]],
                low: [[0, 112], [0.2473037683402756, 1785], [1, 20]],
                mix: [[0, 62], [0.2747629670747301, 87], [0.6399704658382247, 73], [1, 0]],
                pan: [[0, -70], [0.37, 45], [0.68, -30], [1, 55]],
                pitch: [[0, 622], [0.1319751010307563, 887], [0.40656715111532127, 999], [1, 490]]
              },
              preset: "sparkle",
              sync: true,
              tone: "sparkle",
              volume: 18
            },
            tick: {
              duration: 1264,
              enabled: true,
              linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
              noise: "pink",
              points: {
                high: [[0, 330], [1, 330]],
                level: [[0, 0], [0.05, 96], [0.25, 32], [0.65, 6], [1, 0]],
                low: [[0, 7400], [0.36, 1910], [1, 800]],
                mix: [[0, 67], [1, 67]],
                pan: [[0, 0], [1, 0]],
                pitch: [[0, 1210], [0.16, 850], [1, 726]]
              },
              preset: "tick",
              sync: true,
              tone: "sine",
              volume: 18
            },
            wood: {
              duration: 1264,
              enabled: true,
              linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
              noise: "brown",
              points: {
                high: [[0, 95], [1, 95]],
                level: [[0, 0], [0.035, 98], [0.13, 61], [0.36, 27], [1, 0]],
                low: [[0, 8700], [0.14, 2350], [1, 480]],
                mix: [[0, 12], [0.09, 48], [0.27, 78], [1, 50]],
                pan: [[0, 0], [1, 0]],
                pitch: [[0, 620], [0.07, 340], [0.28, 265], [1, 241]]
              },
              preset: "wood",
              sync: true,
              tone: "sine",
              volume: 18
            }
          },
          volume: 6
        },
        previousSource: "off",
        source: "off",
        volume: 100
      },
      lowtime: { source: "custom:loss_03.wav", volume: 61 },
      move: {
        patch: {
          duration: 160,
          enabled: true,
          linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
          noise: "brown",
          points: {
            high: [[0, 95], [0.16767210204876082, 1652], [1, 95]],
            level: [[0, 0], [0.07431077364999865, 73], [0.29398445136166274, 8], [1, 0]],
            low: [[0, 4019], [0.26377929761935154, 179], [1, 480]],
            mix: [[0, 12], [0.09078629038107054, 84], [0.6701755693885199, 64], [1, 0]],
            pan: [[0, 0], [1, -16]],
            pitch: [[0, 318], [0.10726181966014643, 471], [0.32693545972779847, 162], [1, 305]]
          },
          preset: "wood",
          sync: false,
          tone: "sparkle",
          variants: {},
          volume: 86
        },
        previousSource: "custom:choose.wav",
        source: "synth",
        volume: 80
      },
      movereplay: {
        envelope: { attackMs: 393, releaseMs: 264 },
        patch: {
          duration: 1238,
          enabled: true,
          linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
          loop: true,
          noise: "pink",
          points: {
            high: [[0, 3064], [0.2747629670747301, 2056], [0.7168562524099069, 1685], [1, 3064]],
            level: [[0, 37], [0.19513127568720723, 41], [0.4861988425028442, 31], [0.848660436450498, 52], [1, 37]],
            low: [[0, 1135], [0.2884925915379654, 1299], [0.4916907525185576, 809], [0.7525532157838993, 1703], [1, 1135]],
            mix: [[0, 39], [0.2582874628916622, 61], [0.8596441560978928, 49], [1, 39]],
            pan: [[0, 3], [0.3214436500961172, -61], [0.6399704658382247, 39], [1, 3]],
            pitch: [[0, 234], [0.2747629670747301, 225], [0.7855042241500352, 285], [1, 234]]
          },
          preset: "air",
          sync: true,
          tone: "bell",
          variants: {},
          volume: 68
        },
        source: "synth"
      },
      newchallenge: { source: "website", volume: 91 },
      newpm: { source: "website", volume: 89 },
      practicecomplete: { source: "website", volume: 100 },
      practicewrong: { source: "website", volume: 100 },
      previewcapture: {
        patch: {
          duration: 240,
          enabled: true,
          linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
          noise: "white",
          points: {
            high: [[0, 440], [0.07431077364999865, 73], [1, 36]],
            level: [[0, 0], [0.025, 100], [0.12, 39], [0.2088608750544345, 70], [0.4697233634157843, 28], [1, 0]],
            low: [[0, 12800], [0.09353220774491518, 269], [0.2308282390611997, 294], [1, 210]],
            mix: [[0, 15], [0.07980260837768795, 62], [0.2088608750544345, 28], [0.3351732494633445, 87], [0.7388235913206641, 68], [1, 78]],
            pan: [[0, 0], [1, -24]],
            pitch: [[0, 120], [0.06058116173476737, 208], [0.21709863969397247, 111], [0.3681242829254882, 91], [1, 89]]
          },
          preset: "impact",
          sync: false,
          tone: "sine",
          variants: {
            tick: {
              duration: 240,
              enabled: true,
              linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
              noise: "pink",
              points: {
                high: [[0, 330], [1, 330]],
                level: [[0, 0], [0.05, 96], [0.25, 32], [0.65, 6], [1, 0]],
                low: [[0, 7400], [0.36, 1910], [1, 800]],
                mix: [[0, 67], [1, 67]],
                pan: [[0, 0], [1, 0]],
                pitch: [[0, 1210], [0.16, 850], [1, 726]]
              },
              preset: "tick",
              sync: false,
              tone: "sine",
              volume: 58
            }
          },
          volume: 35
        },
        source: "synth"
      },
      previewmove: {
        patch: {
          duration: 160,
          enabled: true,
          linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
          noise: "brown",
          points: {
            high: [[0, 95], [0.16767210204876082, 1652], [1, 95]],
            level: [[0, 0], [0.07431077364999865, 73], [0.29398445136166274, 8], [1, 0]],
            low: [[0, 4019], [0.26377929761935154, 179], [1, 480]],
            mix: [[0, 12], [0.09078629038107054, 84], [0.6701755693885199, 64], [1, 0]],
            pan: [[0, 0], [1, -16]],
            pitch: [[0, 318], [0.10726181966014643, 559], [0.354394658462253, 321], [1, 305]]
          },
          preset: "wood",
          sync: false,
          tone: "sparkle",
          variants: {},
          volume: 65
        },
        source: "synth"
      },
      previewoff: {
        patch: {
          duration: 230,
          enabled: true,
          linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
          noise: "pink",
          points: {
            high: [[0, 626], [0.4807070328711629, 119], [1, 4302]],
            level: [[0, 0], [0.24181195870859437, 77], [1, 0]],
            low: [[0, 88], [0.47246926823162494, 2101], [1, 620]],
            mix: [[0, 0], [0.5026743717819201, 23], [1, 100]],
            pan: [[0, -55], [0.4697233634157843, 7], [1, 55]],
            pitch: [[0, 120], [0.4752151730474656, 226], [1, 64]]
          },
          preset: "air",
          sync: false,
          tone: "sine",
          variants: {
            shimmer: {
              duration: 230,
              enabled: true,
              linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
              noise: "pink",
              points: {
                high: [[0, 460], [1, 460]],
                level: [[0, 0], [0.09, 42], [0.27, 74], [0.53, 38], [1, 0]],
                low: [[0, 1350], [0.24, 7100], [1, 1400]],
                mix: [[0, 93], [1, 93]],
                pan: [[0, 0], [1, 0]],
                pitch: [[0, 745], [0.31, 890], [1, 905]]
              },
              preset: "shimmer",
              sync: false,
              tone: "bell",
              volume: 32
            }
          },
          volume: 22
        },
        source: "synth"
      },
      previewon: {
        patch: {
          duration: 230,
          enabled: true,
          linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
          noise: "pink",
          points: {
            high: [[0, 2800], [0.48345298787901964, 177], [1, 1800]],
            level: [[0, 0], [0.24181195870859437, 77], [1, 0]],
            low: [[0, 88], [0.4752151730474656, 5792], [1, 620]],
            mix: [[0, 0], [0.47246926823162494, 0], [1, 0]],
            pan: [[0, -55], [0.4697233634157843, 7], [1, 55]],
            pitch: [[0, 120], [0.4752151730474656, 209], [1, 64]]
          },
          preset: "air",
          sync: false,
          tone: "sine",
          variants: {
            shimmer: {
              duration: 230,
              enabled: true,
              linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
              noise: "pink",
              points: {
                high: [[0, 460], [1, 460]],
                level: [[0, 0], [0.09, 42], [0.27, 74], [0.53, 38], [1, 0]],
                low: [[0, 1350], [0.24, 7100], [1, 1400]],
                mix: [[0, 93], [1, 93]],
                pan: [[0, 0], [1, 0]],
                pitch: [[0, 745], [0.31, 890], [1, 905]]
              },
              preset: "shimmer",
              sync: false,
              tone: "bell",
              volume: 32
            }
          },
          volume: 18
        },
        source: "synth"
      },
      promotion: {
        patch: {
          duration: 672,
          enabled: true,
          linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
          noise: "white",
          points: {
            high: [[0, 780], [0.5713223937140643, 335], [1, 1900]],
            level: [[0, 0], [0.06881892637430534, 78], [0.1868935110476693, 42], [0.4202967755785566, 59], [0.7992338486132704, 40], [1, 0]],
            low: [[0, 2800], [0.510912136421458, 3281], [1, 9045]],
            mix: [[0, 96], [0.5960357378246943, 94], [1, 81]],
            pan: [[0, -70], [0.37, 45], [0.68, -30], [1, 55]],
            pitch: [[0, 1266], [0.3186976950882605, 758], [1, 999]]
          },
          preset: "sparkle",
          sync: false,
          tone: "sparkle",
          variants: {
            chime: {
              duration: 500,
              enabled: true,
              linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
              noise: "brown",
              points: {
                high: [[0, 130], [1, 130]],
                level: [[0, 0], [0.025, 95], [0.21, 60], [0.55, 27], [1, 0]],
                low: [[0, 15000], [0.32, 4900], [1, 1400]],
                mix: [[0, 100], [1, 100]],
                pan: [[0, 0], [1, 0]],
                pitch: [[0, 659], [1, 659]]
              },
              preset: "chime",
              sync: false,
              tone: "bell",
              volume: 48
            }
          },
          volume: 48
        },
        source: "synth"
      },
      select: {
        patch: {
          duration: 100,
          enabled: true,
          linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
          noise: "white",
          points: {
            high: [[0, 2115], [0.10451590229630181, 490], [1, 57]],
            level: [[0, 0], [0.12373733639121834, 95], [0.49718256215023887, 0], [1, 0]],
            low: [[0, 4219], [0.14845063030983222, 396], [0.41755087076271596, 13315], [1, 666]],
            mix: [[0, 100], [0.41755087076271596, 98], [1, 47]],
            pan: [[0, -70], [1, 77]],
            pitch: [[0, 152], [0.3955835318519588, 383], [1, 749]]
          },
          preset: "sparkle",
          sync: false,
          tone: "sparkle",
          variants: {
            tick: {
              duration: 100,
              enabled: true,
              linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
              noise: "pink",
              points: {
                high: [[0, 330], [1, 330]],
                level: [[0, 0], [0.05, 96], [0.25, 32], [0.65, 6], [1, 0]],
                low: [[0, 7400], [0.36, 1910], [1, 800]],
                mix: [[0, 67], [1, 67]],
                pan: [[0, 0], [1, 0]],
                pitch: [[0, 1210], [0.16, 850], [1, 726]]
              },
              preset: "tick",
              sync: false,
              tone: "sine",
              volume: 25
            }
          },
          volume: 39
        },
        source: "synth"
      },
      snapshotload: {
        patch: {
          duration: 200,
          enabled: true,
          linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
          noise: "pink",
          points: {
            high: [[0, 460], [1, 460]],
            level: [[0, 0], [0.48345298787901964, 67], [1, 0]],
            low: [[0, 1350], [0.1868935110476693, 2005], [1, 1400]],
            mix: [[0, 93], [1, 93]],
            pan: [[0, -100], [1, 69]],
            pitch: [[0, 745], [0.299476286089352, 1252], [1, 905]]
          },
          preset: "shimmer",
          sync: false,
          tone: "bell",
          variants: {
            double: {
              duration: 200,
              enabled: true,
              linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
              noise: "brown",
              points: {
                high: [[0, 120], [1, 120]],
                level: [[0, 0], [0.025, 85], [0.16, 18], [0.36, 0], [0.39, 98], [0.56, 32], [1, 0]],
                low: [[0, 6800], [0.28, 900], [0.39, 6600], [1, 620]],
                mix: [[0, 54], [1, 54]],
                pan: [[0, -16], [0.29, -16], [0.42, 16], [1, 16]],
                pitch: [[0, 630], [0.09, 424], [0.36, 400], [0.39, 488], [0.5, 283], [1, 259]]
              },
              preset: "double",
              sync: false,
              tone: "sine",
              volume: 36
            }
          },
          volume: 36
        },
        source: "synth"
      },
      snapshotsave: {
        patch: {
          duration: 381,
          enabled: true,
          linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
          noise: "pink",
          points: {
            high: [[0, 460], [1, 460]],
            level: [[0, 0], [0.48345298787901964, 67], [1, 0]],
            low: [[0, 1350], [0.1868935110476693, 2005], [1, 1400]],
            mix: [[0, 93], [1, 93]],
            pan: [[0, -100], [1, 69]],
            pitch: [[0, 546], [0.30222221600120064, 1112], [1, 843]]
          },
          preset: "shimmer",
          sync: false,
          tone: "bell",
          variants: {
            double: {
              duration: 200,
              enabled: true,
              linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
              noise: "brown",
              points: {
                high: [[0, 120], [1, 120]],
                level: [[0, 0], [0.025, 85], [0.16, 18], [0.36, 0], [0.39, 98], [0.56, 32], [1, 0]],
                low: [[0, 6800], [0.28, 900], [0.39, 6600], [1, 620]],
                mix: [[0, 54], [1, 54]],
                pan: [[0, -16], [0.29, -16], [0.42, 16], [1, 16]],
                pitch: [[0, 630], [0.09, 424], [0.36, 400], [0.39, 488], [0.5, 283], [1, 259]]
              },
              preset: "double",
              sync: false,
              tone: "sine",
              volume: 36
            }
          },
          volume: 36
        },
        source: "synth"
      },
      victory: { source: "custom:win.wav", volume: 75 }
    },
    hoverMixLight: "oklch(0.8653569657 0.0022022331 17.2009230703)",
    boardLightDark: "oklch(0.3904343341 0.0006124816 300.7)",
    boardGapDark: "oklch(0.3692 0 0)",
    boardDarkDark: "oklch(0.3578244807 0 146.3)",
    lastMoveDark: "oklch(0.300397087 0.0060154475 314.7294762347)",
    selectedDark: "oklch(0.2719585799 0.0100275903 132.64018331)",
    checkSquareDark: "oklch(0.4502720372 0.1203487855 23.2354759329)",
    engineArrowDark: "oklch(0 0 0)",
    hoverMixDark: "oklch(0.2737978582 0.0014714673 17.2471480169)",
    markLastMove: true,
    idleMixPercent: 50,
    hoverMixPercent: 50,
    hoverDesaturation: 60,
    boardCursorEnabled: false,
    boardCursorOutlineEnabled: true,
    boardCursorPointerDotEnabled: true,
    boardCursorPointerDotSizePx: 9,
    boardCursorColor: "oklch(0.92523512 0.1031787883 148.9)",
    boardCursorDiameterPx: 62,
    boardCursorWidthPx: 4,
    boardCursorOpacity: 20,
    boardCursorInsetPercent: 0,
    boardCursorHighlightGapsEnabled: true,
    boardCursorHighlightGapWidthPx: 8,
    boardCursorResponseMs: 265,
    boardCursorCurve: [0.3345309212094262, -6.806380602778218, 0.39272349221365793, -82.97999690308863],
    boardCursorRoundnessPercent: 100,
    boardCursorSpeedThresholdPxPerSecond: 400,
    boardCursorTrailTension: 71,
    boardCursorTrailLengthPx: 2,
    boardCursorGlowPercent: 0,
    moveDotSize: 7,
    squareMoveDots: true,
    moveIndicatorMode: "outline",
    moveOutlineStraightDiagonals: false,
    moveOutlineWidthPx: 2,
    moveOutlineColor: "oklch(0.7426203222 0 250.107923237)",
    moveGlowOpacity: 25,
    moveGlowRadiusPercent: 7,
    movePreviewLinesEnabled: false,
    movePreviewTintBackground: true,
    movePreviewBackgroundColor: "oklch(1 0 0)",
    movePreviewBackgroundPercent: 21,
    movePreviewMixPercent: 7,
    movePreviewMixColor: "oklch(0.7882741408 0 302.2)",
    whitePieceColor: "oklch(0.6513129233 0.1806686821 40.1845294695)",
    blackPieceColor: "oklch(0.7295762377 0.1253229939 228.5101815779)",
    analysisGraphColors: true,
    showPlayTimeInHours: true,
    hideEloRatings: false,
    hideUserGames: true,
    analysisEnabled: false,
    threatColoringEnabled: true,
    threatMouseEnabled: true,
    threatMouseRadiusPercent: 56,
    threatMouseFalloffPercent: 79,
    threatOwnSeeThrough: 0.8,
    threatOpponentSeeThrough: 0.25,
    threatMoveDepth: 3,
    threatDepthFactor: 0.2,
    threatPieceValueInfluencePercent: 100,
    threatMaxMixPercent: 36,
    threatBlendMode: "normal",
    threatGradientPercent: 0,
    threatColoringMode: "opacity",
    primaryButtonColor: "oklch(0.3186928234 0 315)",
    puzzleRatingMaxPosition: 1,
    showPuzzleRatingInterval: false,
    autoZenOnSessionStart: false,
    onlineIndicatorLight: "oklch(0.6554420197 0.1136350274 128.3610368503)",
    onlineIndicatorDark: "oklch(0.4817419714 0.0748867945 128.3610368503)",
    buttonBackgroundDark: "oklch(0.2860830892 0 106.4974103352)",
    buttonBackgroundLight: "oklch(0.7983723788 0 0)",
    clockSize: 90,
    menuScalePercent: 90,
    pieceBounceEnabled: true,
    pieceBounceLoop: false,
    pieceBounceStyle: "wiggle-only",
    pieceBounceWiggleAngle: 5,
    pieceBounceTiming: 1100,
    pieceBounceDuration: 700,
    pieceBounceWiggleDuration: 500,
    pieceBounceCurve: [0.4210072471981957, -2.351343756839282, 0.5466893968128023, -100.85583445469412],
    pieceBounceWiggleCurve: [0.19302565710885183, -14.182400356993378, 0.628528912862142, -88.51132028846204],
    moveAnimationLichessSpeed: false,
    moveAnimationDuration: 150,
    boardFlipEnabled: true,
    boardFlipSound: {
      duration: 510,
      enabled: true,
      linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
      noise: "brown",
      points: {
        high: [[0, 56], [0.2500497233481323, 742], [0.6262408413749894, 172], [1, 20]],
        level: [[0, 0], [0.30222221600120064, 100], [0.7031266279466716, 0], [1, 0]],
        low: [[0, 307], [0.291238496353806, 1036], [1, 20]],
        mix: [[0, 47], [0.21435273487813183, 58], [1, 0]],
        pan: [[0, -89], [0.4120590109390186, 12], [1, 55]],
        pitch: [[0, 182], [0.2033690403267452, 271], [0.4312804450339352, 133], [1, 45]]
      },
      preset: "air",
      sync: true,
      tone: "sine",
      variants: {
        chime: {
          duration: 510,
          enabled: true,
          linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
          noise: "brown",
          points: {
            high: [[0, 130], [1, 130]],
            level: [[0, 0], [0.025, 95], [0.21, 60], [0.55, 27], [1, 0]],
            low: [[0, 15000], [0.32, 4900], [1, 1400]],
            mix: [[0, 100], [1, 100]],
            pan: [[0, 0], [1, 0]],
            pitch: [[0, 659], [1, 659]]
          },
          preset: "chime",
          sync: true,
          tone: "bell",
          volume: 54
        },
        sparkle: {
          duration: 510,
          enabled: true,
          linear: { high: false, level: false, low: false, mix: false, pan: false, pitch: false },
          noise: "white",
          points: {
            high: [[0, 780], [0.55, 460], [1, 1900]],
            level: [[0, 0], [0.11, 72], [0.4, 95], [0.8, 63], [1, 0]],
            low: [[0, 2800], [0.5, 12500], [1, 7500]],
            mix: [[0, 98], [1, 98]],
            pan: [[0, -70], [0.37, 45], [0.68, -30], [1, 55]],
            pitch: [[0, 1010], [0.65, 1035], [1, 1024]]
          },
          preset: "sparkle",
          sync: true,
          tone: "sparkle",
          volume: 54
        }
      },
      volume: 40
    },
    soundReverb: { damping: 71, decay: 2060, enabled: true, mix: 25, predelay: 45 },
    boardFlipDurationMs: 1200,
    boardFlipClockDurationMs: 360,
    boardFlipClockEasePercent: 80,
    boardFlipReplayMoves: 6,
    boardFlipReplayPlyMs: 165,
    boardFlipRewindPlyMs: 98,
    boardFlipReplayMaxMs: 1600,
    boardFlipReplaySlowdownPercent: 167,
    boardFlipEndFadeMs: 1500,
    boardFlipCurve: [0.32317672457013813, -6.805563915019134, 0.6472061248052687, -79.27448036816656],
    boardFlipWobbleCurve: [0.22277323404947916, -90, 0.7658648717971075, -42.60343411504006],
    boardFlipReverse: true,
    boardFlipPitchDeg: -2,
    boardFlipSettlePercent: 41,
    boardFlipSwings: 2,
    boardFlipDecayPercent: 90,
    boardFlipRollDeg: 0.75,
    boardFlipPulsePercent: 1.5,
    boardFlipWobblePercent: 24,
    boardFlipTiltDeg: 0.5,
    boardFlipShrinkPercent: 12.5,
    boardFlipPerspectivePercent: 44,
    boardFlipThicknessPercent: 1.6,
    promotionPreviewIntervalMs: 300,
    movePreviewOriginOpacity: 0,
    movePreviewCorridorWidthPercent: 185,
    movePreviewAnticipationPercent: 9,
    pvSliderHoverThresholdPx: 20,
    pvSliderAreaHeightPx: 50,
    pvPreviewDashed: true,
    moveAnimationTimeDistance: true,
    moveAnimationDistanceFactor: 0.1,
    moveAnimationCurve: [0.2514824867248535, -17.537492682009336, 0.7542110624767485, -85.1984053942622],
    selectedPieceWedgeEnabled: false,
    selectedPieceWedgeOnlySelected: false,
    wedgeShowAllForksEnabled: true,
    wedgeBasePiecePreviewEnabled: false,
    kingMovementFieldsEnabled: true,
    kingMovementCornerRadiusPercent: 100,
    defenseCirclesEnabled: true,
    highlightCascadesEnabled: true,
    defenseHighlightEnabled: true,
    attackHighlightEnabled: true,
    highlightCascadeLinesEnabled: true,
    highlightCascadeLinesHoldEnabled: true,
    highlightCascadeReverseEnabled: false,
    defenseHighlightDepth: 3,
    defenseHighlightWaveIntervalMs: 210,
    defenseHighlightDurationMs: 700,
    defenseHighlightWaveDecayPercent: 20,
    defenseHighlightWhiteMixPercent: 30,
    defensePreviewThresholdMs: 0,
    defenseHighlightLineWidthPercent: 4.5,
    defenseHighlightLineLengthPercent: 69,
    defenseHighlightLineBlurPercent: 40,
    highlightLineOpacityPercent: 50,
    highlightLineDecayPercent: 7,
    highlightLineHoldStartOpacityPercent: 70,
    defenseHighlightLineMaskBlurPx: 1,
    defenseLineAnimationDistancePercent: 4,
    defenseLineAnimationLoopMs: 1200,
    defenseLineAnimationOffsetMs: 80,
    defenseLineBaseWidthPx: 8.8,
    defenseLineCurve: [0.3917787642706008, 8.307138808892704, 0.830204827444894, -104.16703496108303],
    defenseLineEndOffset: 0.3,
    defenseLineGlowBlurPx: 9,
    defenseLineGlowWidthPx: 0,
    defenseLineStartOffset: 0.32,
    defenseLineTipWidthPx: 1.2,
    threatCountFontSizePx: 14,
    threatCountLabelsEnabled: true,
    threatCountOffsetRadius: 0.35,
    threatCountTextOutlineEnabled: false,
    threatPinnedOutlineDark: "oklch(0.3406970569 0 0)",
    threatPinnedOutlineLight: "oklch(0.9551400503 0 0)",
    threatPinnedOutlineWidth: 1.5,
    threatPinnedPieceBrightness: 27,
    threatPinnedPieceDesaturation: 38,
    threatAttackDisplayMode: "segments",
    threatDefenseDisplayMode: "dots",
    moveDotsPlayerColor: true,
    wedgeBaseWidthPercent: 14.7,
    wedgeTipWidthPercent: 3.7,
    wedgeGlowWidthPercent: 0.1,
    wedgeGlowBlurPercent: 17.4,
    wedgeOpacity: 0.27,
    wedgeStartOffsetPercent: 14,
    wedgeEndOffsetPercent: 17,
    wedgePotentialStrategy: "all",
    wedgePotentialCutoffValue: 1,
    wedgePotentialPerPieceCount: 3,
    threatenedPieceOutlineEnabled: true,
    threatMoveFieldDisplayMode: "lines",
    threatArcRadius: 0.4,
    threatArcThickness: 0.04,
    threatArcAngleDeg: 45,
    threatArcGapPercent: 15,
    threatArcRadialGapPercent: 50,
    segmentFigureMargin: 0.05,
    threatSquareRadius: 0.5,
    threatSquareThickness: 0.03,
    threatSquareAngleDeg: 60,
    threatSquareGapPercent: 12,
    threatSquareRadialGapPercent: 75,
    threatSquareFigureMargin: 0.06,
    threatMoveFieldRadius: 0.3,
    threatLineRadius: 0.3,
    threatLineLength: 0.12,
    threatWedgeLengthPercent: 10,
    threatWedgeWidthPercent: 10,
    threatDotSizePercent: 6.5,
    threatLineThickness: 0.035,
    threatLineGap: 0.04,
    threatDotGap: 0.07,
    threatLineGapPercent: 29,
    threatLineFigureMargin: 0.02,
    threatLineCurvature: 0.09,
    threatSquareCornerRadiusPercent: 12,
    threatCenterOutlineEnabled: true,
    threatCenterOutlineStyle: "hatching",
    threatCenterHatchExchangeFilterEnabled: true,
    threatCenterHatchOnlySelectedCanCapture: false,
    threatCenterOutlineWidthPercent: 4,
    threatCenterOutlineOpacity: 100,
    pinnedPieceOutlineEnabled: true,
    pinnedPieceOutlineUsePlayerColor: true,
    pinnedPieceOutlineColor: "oklch(0.189 0.0781 298.9)",
    pinnedPieceOutlineWidthPx: 3,
    pinnedPieceOutlineOpacity: 30,
    pinnedPieceOutlineBlurPx: 2,
    threatCenterHatchSpacingPercent: 10,
    threatCenterHatchThicknessPercent: 4,
    threatCenterHatchAngleDeg: 106,
    threatCenterHatchSpeed: 0.09,
    removeOutlines: true,
    removeGlows: true,
    removeGradients: true,
    removeShadows: true,
    removeRoundedCorners: true,
    disableAnimations: false,
    threatenedPieceOutlineWidthPx: 1.5
  });
  const colors = Object.keys(defaults).filter(key => /Color|Light|Dark/.test(key) && typeof defaults[key] === "string");

  const ranges = {
    boardBevelPercent: [0, 100],
    boardRoundPercent: [0, 100],
    boardTopGapPercent: [0, 30],
    zenBoardUpPercent: [0, 30],
    zenMaterialScalePercent: [50, 300],
    zenBackgroundTintPercent: [0, 40],
    zenClockFontSizePx: [16, 80],
    zenClockMarginPx: [0, 48],
    zenClockLineThicknessPx: [1, 10],
    zenClockLineGapPx: [0, 24],
    zenClockBlinkFrequency: [0.5, 5],
    zenClockWarningThresholdPercent: [1, 100],
    zenClockActiveEndSizePercent: [1, 30],
    zenClockActiveEndBlendPercent: [0, 50],
    idleMixPercent: [0, 100],
    hoverMixPercent: [0, 100],
    hoverDesaturation: [0, 100],
    boardCursorPointerDotSizePx: [1, 20],
    boardCursorDiameterPx: [0, 100],
    boardCursorWidthPx: [0.5, 8],
    boardCursorOpacity: [0, 100],
    boardCursorInsetPercent: [0, 30],
    boardCursorHighlightGapWidthPx: [0, 20],
    boardCursorResponseMs: [35, 1000],
    boardCursorRoundnessPercent: [0, 100],
    boardCursorSpeedThresholdPxPerSecond: [0, 400],
    boardCursorTrailTension: [0, 100],
    boardCursorTrailLengthPx: [0, 60],
    boardCursorGlowPercent: [0, 100],
    moveDotSize: [5, 50],
    moveOutlineWidthPx: [0, 10],
    moveGlowOpacity: [0, 100],
    moveGlowRadiusPercent: [0, 50],
    movePreviewMixPercent: [0, 100],
    movePreviewBackgroundPercent: [0, 100],
    lastMoveLineWidthPercent: [0.05, 2],
    lastMoveLineOpacityPercent: [0, 100],
    engineArrowOutlineWidthPercent: [1, 10],
    engineArrowOpacity: [0, 100],
    engineArrowShaftWidthPercent: [8, 60],
    engineArrowHeadSizePercent: [50, 200],
    engineArrowStartOffsetPercent: [0, 40],
    engineArrowEndOffsetPercent: [0, 40],
    previewRewindOverlapPercent: [0, 90],
    userArrowWidthPercent: [0.5, 20],
    userArrowOpacity: [0, 100],
    userArrowCornerRadiusPercent: [0, 100],
    routeColorVariationPercent: [0, 100],
    previewNumberSizePercent: [60, 150],
    zenPreviewShiftPercent: [0, 100],
    zenPreviewSlideMs: [0, 1000],
    previewMovePauseMs: [0, 1000],
    zenPreviewFadeMs: [0, 2000],
    previewSnapshotWidthPx: [64, 192],
    previewSnapshotSpeed: [.25, 4],
    previewSnapshotHoverScale: [1, 3],
    kingMovementCornerRadiusPercent: [0, 100],
    userArrowDashLengthPercent: [1, 100],
    userArrowDashGapPercent: [0, 100],
    wedgeBaseWidthPercent: [1, 50],
    wedgeTipWidthPercent: [0.5, 25],
    wedgeGlowWidthPercent: [0, 50],
    wedgeGlowBlurPercent: [0, 50],
    wedgeOpacity: [0, 1],
    wedgeStartOffsetPercent: [0, 50],
    wedgeEndOffsetPercent: [0, 50],
    wedgePotentialCutoffValue: [1, 9],
    wedgePotentialPerPieceCount: [1, 5],
    threatArcRadius: [0.3, 0.7],
    threatArcThickness: [0.01, 0.08],
    threatArcAngleDeg: [10, 120],
    threatArcGapPercent: [0, 50],
    threatArcRadialGapPercent: [50, 200],
    segmentFigureMargin: [0, 0.2],
    threatSquareRadius: [0.3, 0.7],
    threatSquareThickness: [0.01, 0.08],
    threatSquareAngleDeg: [10, 120],
    threatSquareGapPercent: [0, 50],
    threatSquareRadialGapPercent: [0, 100],
    threatSquareFigureMargin: [0, 0.2],
    threatMoveFieldRadius: [0.1, 0.7],
    threatLineRadius: [0.1, 0.5],
    threatLineLength: [0, 0.3],
    threatWedgeLengthPercent: [1, 30],
    threatWedgeWidthPercent: [1, 30],
    threatDotSizePercent: [1, 25],
    threatLineThickness: [0.005, 0.1],
    threatLineGap: [0, 0.2],
    threatDotGap: [0, 0.2],
    threatLineGapPercent: [0, 50],
    threatLineFigureMargin: [-0.1, 0.2],
    threatLineCurvature: [-0.5, 0.5],
    threatSquareCornerRadiusPercent: [0, 50],

    threatCenterOutlineWidthPercent: [0, 20],
    threatCenterOutlineOpacity: [0, 100],
    pinnedPieceOutlineWidthPx: [0, 8],
    pinnedPieceOutlineOpacity: [0, 100],
    pinnedPieceOutlineBlurPx: [0, 12],
    threatCenterHatchSpacingPercent: [0.5, 40],
    threatCenterHatchThicknessPercent: [0.25, 20],
    threatCenterHatchAngleDeg: [0, 180],
    threatCenterHatchSpeed: [0, 1],
    defenseHighlightDepth: [1, 6],
    defenseHighlightWaveIntervalMs: [0, 1000],
    defenseHighlightDurationMs: [100, 2000],
    defenseHighlightWaveDecayPercent: [0, 50],
    defenseHighlightWhiteMixPercent: [0, 100],
    defensePreviewThresholdMs: [0, 2000],
    defenseHighlightLineWidthPercent: [0.2, 8],
    defenseHighlightLineLengthPercent: [1, 100],
    defenseHighlightLineBlurPercent: [0, 50],
    highlightLineOpacityPercent: [0, 100],
    highlightLineDecayPercent: [0, 50],
    highlightLineHoldStartOpacityPercent: [0, 100],
    defenseHighlightLineMaskBlurPx: [0, 10],
    threatOwnSeeThrough: [0, 1],
    threatOpponentSeeThrough: [0, 1],
    threatMoveDepth: [1, 5],
    threatDepthFactor: [0, 1],
    threatPieceValueInfluencePercent: [0, 100],
    threatMouseRadiusPercent: [1, 100],
    threatMouseFalloffPercent: [0, 100],
    threatMaxMixPercent: [0, 100],
    threatGradientPercent: [0, 100],
    pieceBounceWiggleAngle: [1, 30],
    pieceBounceTiming: [0, 5000],
    pieceBounceDuration: [200, 1500],
    pieceBounceWiggleDuration: [200, 1500],
    moveAnimationDuration: [0, 500],
    boardFlipDurationMs: [150, 1800],
    boardFlipClockDurationMs: [0, 1500],
    boardFlipClockEasePercent: [0, 100],
    boardFlipReplayMoves: [0, 10],
    boardFlipReplayPlyMs: [0, 500],
    boardFlipRewindPlyMs: [0, 500],
    boardFlipReplayMaxMs: [0, 10000],
    boardFlipReplaySlowdownPercent: [0, 300],
    boardFlipEndFadeMs: [100, 3000],
    boardFlipPitchDeg: [-12, 12],
    boardFlipSettlePercent: [0, 60],
    boardFlipSwings: [1, 6],
    boardFlipDecayPercent: [0, 100],
    boardFlipRollDeg: [0, 5],
    boardFlipPulsePercent: [0, 5],
    boardFlipWobblePercent: [0, 200],
    boardFlipTiltDeg: [0, 10],
    boardFlipShrinkPercent: [0, 40],
    boardFlipPerspectivePercent: [0, 100],
    boardFlipThicknessPercent: [0, 5],
    promotionPreviewIntervalMs: [100, 2000],
    movePreviewOriginOpacity: [0, 1],
    movePreviewCorridorWidthPercent: [0, 200],
    movePreviewAnticipationPercent: [0, 100],
    pvSliderHoverThresholdPx: [0, 60],
    pvSliderAreaHeightPx: [24, 72],
    moveAnimationDistanceFactor: [0, 1],
    puzzleRatingMaxPosition: [0.2, 1]
  };

  function normalize(values = {}) {
    const result = { ...defaults, ...values };
    // Retired replay settings must not affect later imports or exports.
    delete result.boardFlipReplayBaseMs;
    delete result.boardFlipReplayFalloffPercent;
    delete result.boardFlipReplaySlowdownMs;
    delete result.boardFlipReplaySpeedPercent;
    delete result.boardFlipReplayMs;
    delete result.boardFlipReplayMoveMs;
    delete result.boardFlipReplayMixPercent;
    delete result.boardCursorAnticipationPercent;
    delete result.boardCursorDiagonalPinchPercent;
    if (!Object.prototype.hasOwnProperty.call(values, "threatDotGap")
      && Object.prototype.hasOwnProperty.call(values, "threatLineGap")) {
      result.threatDotGap = values.threatLineGap;
    }
    delete result.highlightLineDurationMs;
    delete result.highlightLineArrivalLeadPercent;
    delete result.highlightLineEaseInPercent;
    delete result.highlightLineEaseOutPercent;
    delete result.pvSliderSpacingPx;
    if (!Object.prototype.hasOwnProperty.call(values, "highlightLineDecayPercent")
      && Object.prototype.hasOwnProperty.call(values, "defenseHighlightWaveDecayPercent")) {
      result.highlightLineDecayPercent = values.defenseHighlightWaveDecayPercent;
    }
    const legacyArrowOffset = Number(values.engineArrowCenterOffsetPercent);
    if (Number.isFinite(legacyArrowOffset)) {
      if (!Object.prototype.hasOwnProperty.call(values, "engineArrowStartOffsetPercent")) {
        result.engineArrowStartOffsetPercent = legacyArrowOffset;
      }
      if (!Object.prototype.hasOwnProperty.call(values, "engineArrowEndOffsetPercent")) {
        result.engineArrowEndOffsetPercent = legacyArrowOffset;
      }
    }
    delete result.engineArrowCenterOffsetPercent;
    for (const [percentKey, pixelKey] of [
      ["wedgeBaseWidthPercent", "wedgeBaseWidthPx"],
      ["wedgeTipWidthPercent", "wedgeTipWidthPx"],
      ["wedgeGlowWidthPercent", "wedgeGlowWidthPx"],
      ["wedgeGlowBlurPercent", "wedgeGlowBlurPx"]
    ]) {
      if (!Object.prototype.hasOwnProperty.call(values, percentKey) && Object.prototype.hasOwnProperty.call(values, pixelKey)) {
        result[percentKey] = Number(values[pixelKey]) * 2;
      }
      delete result[pixelKey];
    }
    if (!Object.prototype.hasOwnProperty.call(values, "threatCenterOutlineEnabled")) {
      result.threatCenterOutlineEnabled = values.threatCenterCircleEnabled ?? defaults.threatCenterOutlineEnabled;
    }
    delete result.threatCenterCircleEnabled;
    delete result.threatCenterCircleDiameterPercent;
    delete result.threatCenterCircleThicknessPercent;
    delete result.wedgePotentialWithoutSelection;
    delete result.wedgePotentialEnabled;
    if (!Object.prototype.hasOwnProperty.call(values, "defenseCirclesEnabled")) {
      result.defenseCirclesEnabled = values.defenseLinesEnabled ?? defaults.defenseCirclesEnabled;
    }
    for (const key of [
      "defenseLinesEnabled",
      "defenseLineLength",
      "defenseLineThicknessPx",
      "defenseLineDistance",
      "defenseLineOpacity",
      "defenseLineSegmentsEnabled",
      "defenseLineSegmentsSyncEnabled",
      "defenseLineSegmentRadius",
      "defenseLineSegmentThickness",
      "defenseLineSegmentAngleDeg",
      "defenseLineSegmentGapPercent",
      "defenseLineSegmentRadialGapPercent",
      "threatDisplayMode",
      "threatLineBoardEdgeMargin"
    ]) delete result[key];
    if (!Object.prototype.hasOwnProperty.call(values, "pieceBounceWiggleCurve")) {
      result.pieceBounceWiggleCurve = values.pieceBounceCurve ?? defaults.pieceBounceWiggleCurve;
    }

    if (!["system_pixel", "system_eckig", ...roundPieceSets, "rund", "rund_comic", "cage"].includes(result.pieceSet)) {
      result.pieceSet = defaults.pieceSet;
    }
    if (!["bevel", "round"].includes(result.boardFieldShape)) {
      result.boardFieldShape = defaults.boardFieldShape;
    }
    if (!["rotate-wiggle", "wiggle-only"].includes(result.pieceBounceStyle)) {
      result.pieceBounceStyle = defaults.pieceBounceStyle;
    }
    if (typeof result.captureStyle !== "string" || !Object.hasOwn(captureStyles, result.captureStyle)) {
      result.captureStyle = defaults.captureStyle;
    }
    if (!["oklab", "normal", "multiply", "screen", "overlay", "soft-light", "hard-light", "darken", "lighten", "difference"].includes(result.threatBlendMode)) {
      result.threatBlendMode = defaults.threatBlendMode;
    }
    if (!["dots", "outline"].includes(result.moveIndicatorMode)) {
      result.moveIndicatorMode = defaults.moveIndicatorMode;
    }
    if (!["all", "waterfall"].includes(result.wedgePotentialStrategy)) {
      result.wedgePotentialStrategy = defaults.wedgePotentialStrategy;
    }
    if (result.threatCenterOutlineStyle === "crosshatch") result.threatCenterOutlineStyle = "hatching";
    if (!["outline", "hatching"].includes(result.threatCenterOutlineStyle)) {
      result.threatCenterOutlineStyle = defaults.threatCenterOutlineStyle;
    }
    if (!["both", "lines", "hatch", "none"].includes(result.threatMoveFieldDisplayMode)) {
      result.threatMoveFieldDisplayMode = defaults.threatMoveFieldDisplayMode;
    }
    if (!["normal", "rightClickPreview"].includes(result.userArrowMode)) {
      result.userArrowMode = defaults.userArrowMode;
    }
    const displayModes = ["segments", "lines", "square", "wedge", "dots"];
    const legacyDisplayMode = displayModes.includes(values.threatDisplayMode) ? values.threatDisplayMode : undefined;
    for (const key of ["threatAttackDisplayMode", "threatDefenseDisplayMode"]) {
      result[key] = displayModes.includes(values[key]) ? values[key] : legacyDisplayMode ?? defaults[key];
    }
    for (const [key, [min, max]] of Object.entries(ranges)) {
      const value = Number(result[key]);
      result[key] = Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : defaults[key];
    }
    for (const key of ["threatOwnSeeThrough", "threatOpponentSeeThrough", "threatDepthFactor"]) {
      result[key] = Number(result[key].toFixed(2));
    }
    result.threatMoveDepth = Math.round(result.threatMoveDepth);
    result.previewSnapshotWidthPx = Math.round(result.previewSnapshotWidthPx / 8) * 8;
    result.threatPieceValueInfluencePercent = Math.round(result.threatPieceValueInfluencePercent);
    result.wedgePotentialCutoffValue = Math.round(result.wedgePotentialCutoffValue);
    result.wedgePotentialPerPieceCount = Math.round(result.wedgePotentialPerPieceCount);
    result.threatMaxMixPercent = Math.round(result.threatMaxMixPercent);
    result.threatGradientPercent = Math.round(result.threatGradientPercent);
    result.pieceBounceWiggleAngle = Math.round(result.pieceBounceWiggleAngle);
    result.threatCenterHatchAngleDeg = Math.round(result.threatCenterHatchAngleDeg);
    result.threatCenterHatchSpeed = Number(result.threatCenterHatchSpeed.toFixed(2));
    result.puzzleRatingMaxPosition = Number(result.puzzleRatingMaxPosition.toFixed(2));
    result.defenseHighlightDepth = Math.round(result.defenseHighlightDepth);
    result.defenseHighlightWaveDecayPercent = Math.round(result.defenseHighlightWaveDecayPercent);
    result.highlightLineOpacityPercent = Math.round(result.highlightLineOpacityPercent);
    result.highlightLineDecayPercent = Math.round(result.highlightLineDecayPercent);
    result.highlightLineHoldStartOpacityPercent = Math.round(result.highlightLineHoldStartOpacityPercent);
    result.defenseHighlightLineMaskBlurPx = Number(result.defenseHighlightLineMaskBlurPx.toFixed(1));
    for (const key of ["defenseHighlightWaveIntervalMs", "defenseHighlightDurationMs", "defensePreviewThresholdMs"]) {
      result[key] = Math.round(result[key] / 10) * 10;
    }
    result.defenseHighlightWhiteMixPercent = Math.round(result.defenseHighlightWhiteMixPercent);
    result.threatCenterOutlineWidthPercent = Number(result.threatCenterOutlineWidthPercent.toFixed(1));
    result.engineArrowOutlineWidthPercent = Number(result.engineArrowOutlineWidthPercent.toFixed(1));
    result.engineArrowShaftWidthPercent = Number(result.engineArrowShaftWidthPercent.toFixed(1));
    result.engineArrowStartOffsetPercent = Math.round(result.engineArrowStartOffsetPercent);
    result.engineArrowEndOffsetPercent = Math.round(result.engineArrowEndOffsetPercent);
    result.lastMoveLineWidthPercent = Number(result.lastMoveLineWidthPercent.toFixed(2));
    result.lastMoveLineOpacityPercent = Math.round(result.lastMoveLineOpacityPercent);
    for (const key of ["zenBackgroundTintPercent", "zenClockFontSizePx", "zenClockMarginPx", "zenClockLineThicknessPx", "zenClockLineGapPx", "zenClockWarningThresholdPercent", "zenClockActiveEndSizePercent", "zenClockActiveEndBlendPercent", "zenMaterialScalePercent", "pvSliderAreaHeightPx", "boardCursorPointerDotSizePx", "boardCursorDiameterPx", "boardCursorRoundnessPercent"]) {
      result[key] = Math.round(result[key]);
    }
    result.boardCursorSpeedThresholdPxPerSecond = Math.round(result.boardCursorSpeedThresholdPxPerSecond / 50) * 50;
    result.zenClockBlinkFrequency = Number(result.zenClockBlinkFrequency.toFixed(1));
    result.engineArrowHeadSizePercent = Math.round(result.engineArrowHeadSizePercent);

    result.threatArcGapPercent = Math.round(result.threatArcGapPercent);
    result.threatArcRadialGapPercent = Math.round(result.threatArcRadialGapPercent);
    result.threatSquareAngleDeg = Math.round(result.threatSquareAngleDeg);
    result.threatSquareGapPercent = Math.round(result.threatSquareGapPercent);
    result.threatSquareRadialGapPercent = Math.round(result.threatSquareRadialGapPercent);
    result.threatLineGapPercent = Math.round(result.threatLineGapPercent);
    result.threatSquareCornerRadiusPercent = Math.round(result.threatSquareCornerRadiusPercent);

    result.boardFlipSwings = Math.round(result.boardFlipSwings);
    for (const key of ["soundSettings", "boardFlipSound", "soundReverb"]) {
      // An existing mapping, including an empty one, is a complete user choice.
      if (!result[key] || typeof result[key] !== "object" || Array.isArray(result[key])) result[key] = defaults[key];
    }
    result.boardFlipReplayMoves = Math.round(result.boardFlipReplayMoves);
    const flipCurve = values.boardFlipCurve;
    if (Array.isArray(flipCurve) && flipCurve.length === 4 && flipCurve.every(Number.isFinite)) {
      const first = Math.max(0, Math.min(1, flipCurve[0]));
      result.boardFlipCurve = [
        first, Math.max(-90, Math.min(0, flipCurve[1])),
        Math.max(first, Math.min(1, flipCurve[2])), Math.max(-90, Math.min(0, flipCurve[3]))
      ];
    } else if (Number.isFinite(values.boardFlipEasePercent)) {
      const strength = Math.max(0, Math.min(1, values.boardFlipEasePercent / 100));
      const x = .25 + .25 * strength;
      const y = Math.max(0, .25 * (1 - strength / .65));
      result.boardFlipCurve = [x, -90 * y, 1 - x, -90 * (1 - y)];
    } else result.boardFlipCurve = [...defaults.boardFlipCurve];
    for (const key of ["boardFlipWobbleCurve", "zenPreviewSlideCurve"]) {
      const curve = values[key];
      if (Array.isArray(curve) && curve.length === 4 && curve.every(Number.isFinite)) {
        const first = Math.max(0, Math.min(1, curve[0]));
        result[key] = [first, Math.max(-90, Math.min(0, curve[1])),
          Math.max(first, Math.min(1, curve[2])), Math.max(-90, Math.min(0, curve[3]))];
      } else result[key] = [...defaults[key]];
    }
    delete result.boardFlipEasePercent;
    result.pieceBounceTiming = Math.round(result.pieceBounceTiming / 10) * 10;
    result.pieceBounceDuration = Math.round(result.pieceBounceDuration / 10) * 10;
    result.pieceBounceWiggleDuration = Math.round(result.pieceBounceWiggleDuration / 10) * 10;
    result.moveAnimationDuration = Math.round(result.moveAnimationDuration / 10) * 10;
    result.promotionPreviewIntervalMs = Math.round(result.promotionPreviewIntervalMs / 10) * 10;
    result.moveAnimationDistanceFactor = Number((Math.round(result.moveAnimationDistanceFactor / 0.05) * 0.05).toFixed(2));
    for (const key of ["pieceBounceCurve", "pieceBounceWiggleCurve", "moveAnimationCurve", "boardCursorCurve"]) {
      const curve = Array.isArray(result[key]) ? result[key].map(Number) : null;
      if (!curve || curve.length !== 4 || !curve.every(Number.isFinite)) {
        result[key] = [...defaults[key]];
      } else {
        result[key] = [
          Math.max(0, Math.min(1, curve[0])),
          Math.max(-200, Math.min(120, curve[1])),
          Math.max(0, Math.min(1, curve[2])),
          Math.max(-200, Math.min(120, curve[3]))
        ];
      }
    }

    for (const key of colors) {
      const color = globalThis.LichessColors.parse(result[key]);
      result[key] = color && color.alpha === 1 ? globalThis.LichessColors.format(color) : defaults[key];
    }

    for (const key of [
      "enabled",
      "boardCursorEnabled",
      "boardCursorOutlineEnabled",
      "boardCursorPointerDotEnabled",
      "boardCursorHighlightGapsEnabled",
      "markLastMove",
      "showPuzzleRatingInterval",
      "autoZenOnSessionStart",
      "squareMoveDots",
      "moveOutlineStraightDiagonals",
      "analysisGraphColors",
      "engineArrowOutlineEnabled",
      "userArrowDashed",
      "movePreviewLinesEnabled",
      "movePreviewTintBackground",
      "pvPreviewDashed",
      "showPlayTimeInHours",
      "hideEloRatings",
      "hideUserGames",
      "analysisEnabled",
      "removeOutlines",
      "removeGlows",
      "removeGradients",
      "removeShadows",
      "removeRoundedCorners",
      "disableAnimations",
      "monochromeBoard",
      "squareOutline",
      "boardBevelEnabled",
      "threatColoringEnabled",
      "threatMouseEnabled",
      "pieceBounceEnabled",
      "pieceBounceLoop",
      "selectedPieceWedgeEnabled",
      "selectedPieceWedgeOnlySelected",
      "wedgeShowAllForksEnabled",
      "wedgeBasePiecePreviewEnabled",
      "kingMovementFieldsEnabled",

      "defenseCirclesEnabled",
      "highlightCascadesEnabled",
      "defenseHighlightEnabled",
      "attackHighlightEnabled",
      "highlightCascadeLinesEnabled",
      "highlightCascadeLinesHoldEnabled",
      "highlightCascadeReverseEnabled",


      "moveDotsPlayerColor",
      "threatenedPieceOutlineEnabled",
      "pinnedPieceOutlineEnabled",
      "pinnedPieceOutlineUsePlayerColor",
      "threatCenterOutlineEnabled",
      "threatCenterHatchExchangeFilterEnabled",
      "threatCenterHatchOnlySelectedCanCapture",
      "boardFlipEnabled",
      "boardFlipReverse",
      "moveAnimationLichessSpeed",
      "moveAnimationTimeDistance",
      "complexPawn",
      "zenBackgroundEnabled",
      "zenClockShowTimeOnlyWhenLow"
    ]) {
      result[key] = Boolean(result[key]);
    }

    return result;
  }

  // Some older profiles had one shared slider/curve. Preserve the independent
  // control's effective value on the first edit, without writing on page load.
  function createSettingPatch(stored) {
    const saved = new Set(Object.keys(stored));
    const companions = {
      threatLineGap: "threatDotGap",
      defenseHighlightWaveDecayPercent: "highlightLineDecayPercent",
      pieceBounceCurve: "pieceBounceWiggleCurve",
    };
    return (key, value, current) => {
      const patch = { [key]: value };
      const other = companions[key];
      if (other && !saved.has(other)) {
        patch[other] = current[other];
        saved.add(other);
      }
      saved.add(key);
      return patch;
    };
  }

  function bindFineInputs(controls) {
    for (const control of controls) {
      if (control.type !== "range") continue;
      const coarseStep = control.step || "1";
      const fineStep = Math.min(1, Number(coarseStep) || 1);
      const decimals = (String(fineStep).split(".")[1] || "").length;
      let drag;
      control.title = [control.title, "Shift + Ziehen bewegt den Wert viermal langsamer"].filter(Boolean).join(". ");
      const clearPointerFocus = () => control.classList.remove("fine-pointer-focused");
      control.addEventListener("blur", clearPointerFocus);
      control.addEventListener("keydown", clearPointerFocus);
      control.addEventListener("pointerdown", event => {
        if (!event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        control.classList.add("fine-dragging");
        control.step = fineStep < 1 ? "any" : "1";
        drag = {
          pointerId: event.pointerId,
          value: Number(control.value),
          x: event.clientX,
          width: Math.max(1, control.getBoundingClientRect().width),
          min: Number(control.min),
          max: Number(control.max),
          step: fineStep,
          decimals
        };
        control.setPointerCapture(event.pointerId);
      });
      const finishDrag = event => {
        if (!drag || event.pointerId !== drag.pointerId) return;
        drag = undefined;
        control.step = coarseStep;
        control.classList.remove("fine-dragging");
        control.classList.add("fine-pointer-focused");
        control.dispatchEvent(new Event("change", { bubbles: true }));
      };
      control.addEventListener("pointermove", event => {
        if (!drag || event.pointerId !== drag.pointerId) return;
        const change = (event.clientX - drag.x) / drag.width * (drag.max - drag.min) * 0.25;
        const steppedValue = Math.round((drag.value + change) / drag.step) * drag.step;
        const nextValue = Number(Math.max(drag.min, Math.min(drag.max, steppedValue)).toFixed(drag.decimals));
        if (Number(control.value) === nextValue) return;
        control.value = String(nextValue);
        control.dispatchEvent(new Event("input", { bubbles: true }));
      });
      control.addEventListener("pointerup", finishDrag);
      control.addEventListener("pointercancel", finishDrag);
    }
  }

  function getPieceAsset(settings, color, letter) {
    const { pieceSet, complexPawn } = settings;
    if (pieceSet === "cage") return `cage/cage_${letter}.svg`;
    // System Rund shares one shape per piece between both colors.
    if (roundPieceSets.has(pieceSet)) return `${pieceSet}/b${letter}${letter === "p" ? "_2" : ""}.svg`;
    const suffix = letter === "p" && complexPawn && ["system_pixel", "system_eckig"].includes(pieceSet) ? "_2" : "";
    return `${pieceSet}/${color}${letter}${suffix}.svg`;
  }

  globalThis.LichessSettings = { defaults, normalize, createSettingPatch, bindFineInputs, getPieceAsset, captureStyles };
})();
});
