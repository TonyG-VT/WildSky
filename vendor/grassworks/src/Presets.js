export const presetsBladeOptions = [
        { value: "default", label: "Default" },
        { value: "patchy", label: "Patchy" },
        { value: "kentuckyBluegrass", label: "Kentucky Bluegrass" },
        { value: "perennialRyegrass", label: "Perennial Ryegrass" },
        { value: "tallFescue", label: "Tall Fescue" },
        { value: "sheepFescue", label: "Sheep Fescue" },
        { value: "bermudagrass", label: "Bermuda Grass" },
        { value: "buffalograss", label: "Buffalo Grass" },
        { value: "switchgrass", label: "Switchgrass" },
        { value: "ghostOfTsushima", label: "Ghost of Tsushima" },
        { value: "fantasyEmerald", label: "Fantasy Emerald" },
        { value: "goldenPrairie", label: "Golden Prairie" }
      ];

export const PRESETSBLADE = {

        // ---------------------------------------------------------
        // DEFAULT
        // Balanced Grassworks look
        // ---------------------------------------------------------
        default: {
                "baseColor": "#354d12",
      "tipColor": "#82c007",
      "bladeWidth": 0.15,
      "bladeHeight": 2,
      "bladeStiffness": 1,
      "windIntensity": 2,
      "windDirection": 0,
      "windNoiseScale": 0.16,
      "simulationSpeed": 1,
      baseBendScale:1,
"baseBend": 0.11,
      "sheen": 0.25,
      "aoIntensity": 1,
      "heightVariationIntensity": 0.6,
      "widthVariationIntensity": 0.81,
      "colorVariationIntensity": 1.17,
      "variationColor": "#13a300",
      "colorNoiseScale": 0.98,
      "useBladeTexture": true
        },

        patchy:{
                "baseColor": "#3e5204",
                "tipColor": "#6dcc1b",
                "bladeWidth": 0.1,
                "bladeHeight": 1.8,
                "bladeStiffness": 0.9,
                "windIntensity": 0.05,
                "windDirection": 3.13840734641021,
                "windNoiseScale": 2,
                "simulationSpeed": 1.6,
                "baseBendScale": 1.6,
                "baseBend": 0.5,
                "sheen": 0.4,
                "aoIntensity": 0.9,
                "heightVariationIntensity": 1.5,
                "widthVariationIntensity": 0.2,
                "colorVariationIntensity": 0.9,
                "variationColor": "#8a6c00",
                "colorNoiseScale": 0,
                "useBladeTexture": true,
        },
    
    
        // ---------------------------------------------------------
        // KENTUCKY BLUEGRASS
        // Dense, lush, dark green, fine textured
        // ---------------------------------------------------------
        kentuckyBluegrass: {
                "baseColor": "#263f0d",
                "tipColor": "#209d9b",
                "bladeWidth": 0.1,
                "bladeHeight": 2.69,
                "bladeStiffness": 0.88,
                "windIntensity": 0.16,
                "windDirection": 0,
                "windNoiseScale": 1.7,
                "simulationSpeed": 1.35,
                baseBendScale:1,
"baseBend": 0.42,
                "sheen": 0.3,
                "aoIntensity": 0.85,
                "heightVariationIntensity": 1.25,
                "widthVariationIntensity": 0.91,
                "colorVariationIntensity": 0.86,
                "variationColor": "#778b20",
                "colorNoiseScale": 1.2,
                "useBladeTexture": true
        },
    
    
        // ---------------------------------------------------------
        // PERENNIAL RYEGRASS
        // Dark green, narrow, glossy, upright
        // ---------------------------------------------------------
        perennialRyegrass: {
            baseColor: "#21480b",
            tipColor: "#63a51d",
    
            bladeWidth: 0.115,
            bladeHeight: 1.9,
    
            bladeStiffness: 1.05,
            windIntensity: 0.12,
            windDirection: 0,
            windNoiseScale: 1.85,
            simulationSpeed: 1.55,
    
            baseBend: 0.28,
    
            sheen: 0.52,
            aoIntensity: 0.82,
    
            heightVariationIntensity: 1.15,
            widthVariationIntensity: 0.46,
            colorVariationIntensity: 0.58,
    
            variationColor: "#739d1d",
            colorNoiseScale: 0.95,
    
            useBladeTexture: true
        },
    
    
        // ---------------------------------------------------------
        // TALL FESCUE
        // Coarser, wider, stronger upright structure
        // ---------------------------------------------------------
        tallFescue: {
            baseColor: "#304813",
            tipColor: "#91c229",
    
            bladeWidth: 0.19,
            bladeHeight: 3,
    
            bladeStiffness: 1.32,
            windIntensity: 0.10,
            windDirection: 0,
            windNoiseScale: 1.45,
            simulationSpeed: 1.15,
    
            baseBend: 0.24,
    
            sheen: 0.20,
            aoIntensity: 0.78,
    
            heightVariationIntensity: 1.35,
            widthVariationIntensity: 0.72,
            colorVariationIntensity: 0.62,
    
            variationColor: "#8a8b25",
            colorNoiseScale: 0.75,
    
            useBladeTexture: true
        },
    
    
        // ---------------------------------------------------------
        // SHEEP FESCUE
        // Extremely fine, stiff, blue/gray-green
        // ---------------------------------------------------------
        sheepFescue: {
                "baseColor": "#34492d",
                "tipColor": "#78945a",
                "bladeWidth": 0.1,
                "bladeHeight": 3.01,
                "bladeStiffness": 1.4,
                "windIntensity": 0.1,
                "windDirection": 0,
                "windNoiseScale": 2.4,
                "simulationSpeed": 0.95,
                baseBendScale:1,
"baseBend": 0.33,
                "sheen": 0.14,
                "aoIntensity": 0.74,
                "heightVariationIntensity": 0.79,
                "widthVariationIntensity": 0.61,
                "colorVariationIntensity": 1.13,
                "variationColor": "#8b966b",
                "colorNoiseScale": 0.62,
                "useBladeTexture": true
        },
    
    
        // ---------------------------------------------------------
        // BERMUDAGRASS
        // Very fine, dense, low, vivid warm-season turf
        // ---------------------------------------------------------
        bermudagrass: {
                "baseColor": "#24530a",
      "tipColor": "#307916",
      "bladeWidth": 0.07,
      "bladeHeight": 1.4,
      "bladeStiffness": 0.53,
      "windIntensity": 0.035,
      "windDirection": 0,
      "windNoiseScale": 2,
      "simulationSpeed": 1.8,
      "baseBendScale": 2,
      "baseBend": 0.94,
      "sheen": 0.46,
      "aoIntensity": 1,
      "heightVariationIntensity": 0.59,
      "widthVariationIntensity": 0.58,
      "colorVariationIntensity": 0.92,
      "variationColor": "#67a31f",
      "colorNoiseScale": 1.18,
      "useBladeTexture": true
        },
    
    
        // ---------------------------------------------------------
        // BUFFALOGRASS
        // Short, dense, softer, slightly desaturated
        // ---------------------------------------------------------
        buffalograss: {
                "baseColor": "#606d40",
                "tipColor": "#9ea85d",
                "bladeWidth": 0.08,
                "bladeHeight": 1.72,
                "bladeStiffness": 1.68,
                "windIntensity": 0.025,
                "windDirection": 0,
                "windNoiseScale": 1.9,
                "simulationSpeed": 1.15,
                baseBendScale:1,
"baseBend": 0.28,
                "sheen": 0.12,
                "aoIntensity": 0.97,
                "heightVariationIntensity": 1.8,
                "widthVariationIntensity": 0.16,
                "colorVariationIntensity": 0.34,
                "variationColor": "#259d5f",
                "colorNoiseScale": 0.72,
                "useBladeTexture": true
        },
    
    
        // ---------------------------------------------------------
        // SWITCHGRASS
        // Tall prairie grass with broad-scale movement
        // ---------------------------------------------------------
        switchgrass: {
                "baseColor": "#384d15",
                "tipColor": "#c0d775",
                "bladeWidth": 0.1,
                "bladeHeight": 2.95,
                "bladeStiffness": 1.12,
                "windIntensity": 0.085,
                "windDirection": 0,
                "windNoiseScale": 0.72,
                "simulationSpeed": 0.8,
                baseBendScale:1,
"baseBend": 0.33,
                "sheen": 0.11,
                "aoIntensity": 0.57,
                "heightVariationIntensity": 0.92,
                "widthVariationIntensity": 1.14,
                "colorVariationIntensity": 0.88,
                "variationColor": "#9a8d37",
                "colorNoiseScale": 0.48,
                "useBladeTexture": true
        },

            // ---------------------------------------------------------
    // GHOST OF TSUSHIMA
    // Long flowing Japanese field grass.
    // Golden-green, very curved, calm but responsive.
    // ---------------------------------------------------------
    ghostOfTsushima: {
        "baseColor": "#3e5204",
        "tipColor": "#106105",
        "bladeWidth": 0.25,
        "bladeHeight": 3.25,
        "bladeStiffness": 0.45,
        "windIntensity": 1.21,
        "windDirection": 3.13840734641021,
        "windNoiseScale": 0.12,
        "simulationSpeed": 1.05,
        "baseBendScale": 0.3,
        "baseBend": 0.93,
        "sheen": 0.32,
        "aoIntensity": 1,
        "heightVariationIntensity": 1.28,
        "widthVariationIntensity": 0.2,
        "colorVariationIntensity": 0.23,
        "variationColor": "#166105",
        "colorNoiseScale": 0,
        "useBladeTexture": true
    },


    // ---------------------------------------------------------
    // FANTASY EMERALD
    // Saturated magical fantasy grass.
    // Very lush, soft, bright green and highly varied.
    // ---------------------------------------------------------
    fantasyEmerald: {
        "baseColor": "#123d1c",
        "tipColor": "#41c200",
        "bladeWidth": 0.3,
        "bladeHeight": 2,
        "bladeStiffness": 0.05,
        "windIntensity": 0.37,
        "windDirection": -1.18159265358979,
        "windNoiseScale": 0.15,
        "simulationSpeed": 1.45,
        baseBendScale:1,
"baseBend": 0.05,
        "sheen": 0.09,
        "aoIntensity": 0.33,
        "heightVariationIntensity": 0.8,
        "widthVariationIntensity": 0.16,
        "colorVariationIntensity": 0.42,
        "variationColor": "#00fa57",
        "colorNoiseScale": 0.37,
        "useBladeTexture": false
    },


    // ---------------------------------------------------------
    // GOLDEN PRAIRIE
    // Highly stylized dry summer grass.
    // Tall, warm, loose and flowing.
    // ---------------------------------------------------------
    goldenPrairie: {
        "baseColor": "#725f20",
      "tipColor": "#ecca41",
      "bladeWidth": 0.3,
      "bladeHeight": 2.27,
      "bladeStiffness": 0.62,
      "windIntensity": 0.2,
      "windDirection": 0,
      "windNoiseScale": 0.09,
      "simulationSpeed": 1.23,
      baseBendScale:0.15,
"baseBend": 0.02,
      "sheen": 0.19,
      "aoIntensity": 0.37,
      "heightVariationIntensity": 0.8,
      "widthVariationIntensity": 0.57,
      "colorVariationIntensity": 0,
      "variationColor": "#b88932",
      "colorNoiseScale": 0,
      "useBladeTexture": false
    }
    
    };





export const PRESETSBILLBOARD = {

    default: {
        "baseColor": "#354d12",
        "tipColor": "#6da300",
        "bladeWidth": 1.5,
        "bladeHeight": 1,
        "windIntensity": 1,
        "windDirection": 0,
        "simulationSpeed": 1,
        "windNoiseScale": 0.3,
        "aoIntensity": 0.6,
        "heightVariationIntensity": 0.6,
        "widthVariationIntensity": 0.5,
        "sheen": 0.2,
        "colorVariationIntensity": 0.4,
        "variationColor": "#7b9400",
        "colorNoiseScale": 1
    }
};