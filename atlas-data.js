/**
 * ASHTAPOR WORLD ATLAS — MASTER GM CONFIGURATION
 * Edit this file on GitHub to:
 * 1. Add new maps uploaded to the /maps/ folder
 * 2. Publish official world pins or campaign milestones visible to all players
 */

window.ASHTAPOR_ATLAS_CONFIG = {
  // Default calendar year shown when opening the Calendar tab
  defaultCalendarYear: 299,

  // Campaign Milestones (highlighted with a gold border & jump button on the calendar)
  campaignMilestones: [
    {
      id: "campaign-3-start",
      year: 295,
      monthId: 3, // Terra
      day: 2,
      label: "Campaign 3 Start",
      icon: "🚩"
    }
  ],

  // Pre-configured Campaign Maps (place .webp files inside the /maps/ folder)
  maps: {
    durin: {
      id: "durin",
      name: "Continent of Durin",
      type: "Continent",
      icon: "🗺️",
      file: "maps/durin-continent.webp"
    },
    adrazzar: {
      id: "adrazzar",
      name: "Adrazzar Metropolis",
      type: "City",
      icon: "🏙️",
      file: "maps/adrazzar-city.webp"
    },
    bifrostgard: {
      id: "bifrostgard",
      name: "Bifrostgard City",
      type: "City",
      icon: "🏙️",
      file: "maps/bifrostgard-city.webp"
    },
    cosmos: {
      id: "cosmos",
      name: "The Cosmos",
      type: "Cosmology",
      icon: "🌌",
      file: "maps/the-cosmos.webp"
    },
    "canyon-post": {
      id: "canyon-post",
      name: "Canyon Post Station",
      type: "Town",
      icon: "🏘️",
      file: "maps/canyon-post-station-town.webp"
    },
    draconia: {
      id: "draconia",
      name: "Draconia Plane",
      type: "Plane",
      icon: "🪐",
      file: "maps/draconia-plane.webp"
    },
    "fort-ranzha": {
      id: "fort-ranzha",
      name: "Fort Ranzha City",
      type: "City",
      icon: "🏰",
      file: "maps/fort-ranzha-city.webp"
    }
  },

  // Official GM Map Pins (Read-only for players; visible to everyone who opens the link)
  // Allowed categories: "Location" | "NPC" | "Quest" | "Encounter" | "Trade" | "Note"
  officialMapPins: [
    // Example:
    // {
    //   id: "gm-pin-1",
    //   mapId: "durin",
    //   lat: 850,
    //   lng: 1120,
    //   title: "Adrazzar",
    //   category: "Location",
    //   notes: "Grand Metropolis of Durin."
    // }
  ],

  // Official GM Year-Specific Calendar Events
  // Key format: "YEAR-MONTHID-DAY" (e.g., "295-3-2")
  officialYearEvents: {
    // "299-1-15": [
    //   { label: "Council of Adrazzar Convenes", type: "holiday", icon: "📜" }
    // ]
  },

  // Ashtapor Calendar Structure (240 Days · 12 Months · 6-Day Weeks · 20 Days/Month)
  calendar: {
    daysOfWeek: ["Rubrus", "Caerus", "Viridus", "Flavus", "Malus", "Sanctus"],
    seasons: [
      {
        name: "Spring",
        monthsRange: "Ignis 1 – Terra 20",
        theme: "Elemental Chaos",
        months: [
          {
            id: 1,
            name: "Ignis",
            synonym: "Fire",
            importance: "Elemental Chaos",
            events: {
              1: { label: "Day of Zenith", type: "holiday", icon: "☀️" },
              13: { label: "Festival of Masks", type: "holiday", icon: "🎭" }
            }
          },
          {
            id: 2,
            name: "Aqua",
            synonym: "Water",
            importance: "Elemental Chaos",
            events: {
              4: { label: "Eclipse 1 (Amun-Ra & Dai)", type: "eclipse", icon: "⛯" },
              20: { label: "Feast of Tides", type: "holiday", icon: "⚓" }
            }
          },
          {
            id: 3,
            name: "Terra",
            synonym: "Earth",
            importance: "Elemental Chaos",
            events: {
              1: { label: "The Groundbreaking (Harvest)", type: "holiday", icon: "🌾" },
              8: { label: "Yearly Eclipse 2", type: "eclipse", icon: "⛯" }
            }
          }
        ]
      },
      {
        name: "Summer",
        monthsRange: "Ventus 1 – Mors 20",
        theme: "Air & First Duality Cycle",
        months: [
          {
            id: 4,
            name: "Ventus",
            synonym: "Air",
            importance: "Elemental Chaos",
            events: {
              12: { label: "Yearly Eclipse 3", type: "eclipse", icon: "⛯" },
              15: { label: "Whispering Ascent", type: "holiday", icon: "🪁" }
            }
          },
          {
            id: 5,
            name: "Vita",
            synonym: "Life",
            importance: "Positive",
            events: {
              1: { label: "Festival of Life", type: "holiday", icon: "🌱" },
              16: { label: "Yearly Eclipse 4", type: "eclipse", icon: "⛯" }
            }
          },
          {
            id: 6,
            name: "Mors",
            synonym: "Death",
            importance: "Negative",
            events: {
              20: { label: "Vigil of Ancestors / Eclipse 5", type: "holiday", icon: "💀" }
            }
          }
        ]
      },
      {
        name: "Rainy Season",
        monthsRange: "Impet 1 – Lux 20",
        theme: "Force, Time & Light",
        months: [
          {
            id: 7,
            name: "Impet",
            synonym: "Force",
            importance: "Positive",
            events: {
              4: { label: "Yearly Eclipse 6", type: "eclipse", icon: "⛯" }
            }
          },
          {
            id: 8,
            name: "Tempa",
            synonym: "Time",
            importance: "Negative",
            events: {
              8: { label: "Yearly Eclipse 7", type: "eclipse", icon: "⛯" }
            }
          },
          {
            id: 9,
            name: "Lux",
            synonym: "Light",
            importance: "Positive",
            events: {
              1: { label: "The Illumination", type: "holiday", icon: "🕯️" },
              12: { label: "Yearly Eclipse 8", type: "eclipse", icon: "⛯" }
            }
          }
        ]
      },
      {
        name: "Winter",
        monthsRange: "Umbra 1 – Luna 20",
        theme: "Shadow, Sun & Twin Moons",
        months: [
          {
            id: 10,
            name: "Umbra",
            synonym: "Shadow",
            importance: "Negative",
            events: {
              16: { label: "Yearly Eclipse 9", type: "eclipse", icon: "⛯" },
              20: { label: "The Shadow Wane", type: "holiday", icon: "🌑" }
            }
          },
          {
            id: 11,
            name: "Solis",
            synonym: "Sun",
            importance: "Positive",
            events: {}
          },
          {
            id: 12,
            name: "Luna",
            synonym: "Moon",
            importance: "Negative",
            events: {
              20: { label: "Moon Harmony / Eclipse 10", type: "holiday", icon: "🌕" }
            }
          }
        ]
      }
    ]
  }
};
