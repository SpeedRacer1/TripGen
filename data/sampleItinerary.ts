import { AdventureMode, GeneratedResponse, Journal, SavedTrip, TripFormData } from '../types';

export const SAMPLE_ITINERARY_FORM: TripFormData = {
  destination: 'Tokyo & Kyoto',
  legs: [
    { destination: 'Tokyo', days: 2 },
    { destination: 'Kyoto', days: 2 },
  ],
  startDate: '2026-10-14',
  endDate: '2026-10-17',
  travelers: { count: 2, ages: '31, 29' },
  mode: AdventureMode.MIXED,
  pace: 'Balanced',
  budget: 'Mid-Range',
  preferences: 'Neighborhood kissaten coffee shops, architectural temples, ceramics, izakaya dining',
};

export const SAMPLE_ITINERARY_RESPONSE: GeneratedResponse = {
  options: [
    {
      tripTitle: 'Tokyo to Kyoto: Cedar Shrines, Matcha Gardens & Alleyway Dining',
      summary:
        'A four-day autumn passage pairing Shitamachi wooden lanes and quiet gallery mornings in Tokyo with mossy hillside temple walks and lantern-lit tea rooms in Kyoto.',
      schedule: [
        {
          day: 'Day 1',
          date: '2026-10-14',
          mainTransport: 'Ginza & Yamanote Line · 18 min hops',
          morning: [
            {
              title: 'Senso-ji & Nakamise Side Lanes',
              description:
                'Arrive just after dawn before tour buses reach the Kaminarimon lantern gate, then wander the quiet artisan backstreets west of the pagoda.',
              location: 'Asakusa, Tokyo',
              link: 'https://www.senso-ji.jp/english/',
              coordinates: { lat: 35.7148, lng: 139.7967 },
              rating: 4.8,
              userRatingCount: 68400,
              verified: true,
              pinned: true,
              photoUrl:
                'https://images.unsplash.com/photo-1540959733332-eab4deabeeaf?q=80&w=800&auto=format&fit=crop',
            },
          ],
          afternoon: [
            {
              title: 'Nezu Museum & Bamboo Courtyard',
              description:
                'Kengo Kuma’s slate-bamboo entry gallery opens onto a sunken forest path dotted with stone lanterns and seasonal teahouses.',
              location: 'Minami-Aoyama, Tokyo',
              link: 'https://www.nezu-muse.or.jp/en/',
              coordinates: { lat: 35.6621, lng: 139.717 },
              rating: 4.7,
              userRatingCount: 7900,
              verified: true,
              photoUrl:
                'https://images.unsplash.com/photo-1503899036084-c55cdd92da26?q=80&w=800&auto=format&fit=crop',
            },
          ],
          evening: [
            {
              title: 'Omoide Yokocho Charcoal Yakitori',
              description:
                'Slide onto an eight-seat cedar counter for binchotan-grilled skewers and yuzu highballs under warm paper lanterns.',
              location: 'Shinjuku, Tokyo',
              link: '',
              coordinates: { lat: 35.6929, lng: 139.6995 },
              rating: 4.6,
              userRatingCount: 15200,
              verified: true,
              photoUrl:
                'https://images.unsplash.com/photo-1554797589-7241bb691973?q=80&w=800&auto=format&fit=crop',
            },
          ],
        },
        {
          day: 'Day 2',
          date: '2026-10-15',
          mainTransport: 'Chiyoda Metro & Tokaido Shinkansen → Kyoto',
          morning: [
            {
              title: 'Meiji Jingu Forest Walk & Yanaka Roastery',
              description:
                'Step beneath 120,000 evergreens through towering hinoki torii gates, followed by pour-over single-origin filter coffee in cozy Yanaka.',
              location: 'Shibuya, Tokyo',
              link: 'https://www.meijijingu.or.jp/en/',
              coordinates: { lat: 35.6764, lng: 139.6993 },
              rating: 4.8,
              userRatingCount: 51200,
              verified: true,
              photoUrl:
                'https://images.unsplash.com/photo-1528360983277-13d401cdc186?q=80&w=800&auto=format&fit=crop',
            },
          ],
          afternoon: [
            {
              title: 'Higashiyama Slate Stairs & Ninenzaka',
              description:
                'Touch down at Kyoto Station and climb the preserved wooden machiya incline past handmade pottery studios and incense shops.',
              location: 'Higashiyama, Kyoto',
              link: '',
              coordinates: { lat: 34.9977, lng: 135.7808 },
              rating: 4.9,
              userRatingCount: 28100,
              verified: true,
              photoUrl:
                'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=800&auto=format&fit=crop',
            },
          ],
          evening: [
            {
              title: 'Pontocho Riverside Kaiseki',
              description:
                'Dine overlooking the Kamo River with seasonal matsutake broth, sesame tofu, and chilled Fushimi sake.',
              location: 'Nakagyo Ward, Kyoto',
              link: '',
              coordinates: { lat: 35.0056, lng: 135.7711 },
              rating: 4.7,
              userRatingCount: 6400,
              verified: true,
              photoUrl:
                'https://images.unsplash.com/photo-1528164344705-47542687000d?q=80&w=800&auto=format&fit=crop',
            },
          ],
        },
        {
          day: 'Day 3',
          date: '2026-10-16',
          mainTransport: 'Sagano Scenic Rail · Walking Loop',
          morning: [
            {
              title: 'Arashiyama Bamboo & Okochi Sanso Villa',
              description:
                'Bypass the busiest central walkway into Okochi Sanso’s cliffside maple garden, ending with ceremonial matcha overlooking the Katsura gorge.',
              location: 'Arashiyama, Kyoto',
              link: '',
              coordinates: { lat: 35.0168, lng: 135.6695 },
              rating: 4.8,
              userRatingCount: 14800,
              verified: true,
              photoUrl:
                'https://images.unsplash.com/photo-1492571350019-22de08371fd3?q=80&w=800&auto=format&fit=crop',
            },
          ],
          afternoon: [
            {
              title: 'Tenryu-ji Sogenchi Pond Garden',
              description:
                'Fourteenth-century Zen landscape architecture framed deliberately against the wooded Arashiyama peaks.',
              location: 'Saga Tenryuji, Kyoto',
              link: 'https://www.tenryuji.com/en/',
              coordinates: { lat: 35.0157, lng: 135.6738 },
              rating: 4.7,
              userRatingCount: 19300,
              verified: true,
            },
          ],
          evening: [
            {
              title: 'Gion Shirakawa Lantern Walk',
              description:
                'Stroll beside the willow-lined canal as latticed teahouses light up along quiet flagstone lanes.',
              location: 'Gion, Kyoto',
              link: '',
              coordinates: { lat: 35.0049, lng: 135.7747 },
              rating: 4.8,
              userRatingCount: 22100,
              verified: true,
            },
          ],
        },
        {
          day: 'Day 4',
          date: '2026-10-17',
          mainTransport: 'Keihan Line · Early Temple Express',
          morning: [
            {
              title: 'Fushimi Inari Summit Trail',
              description:
                'Climb past the lower crowds to Yotsutsuji viewpoint for sweeping southern Kyoto views framed in vermilion torii gates.',
              location: 'Fushimi Ward, Kyoto',
              link: 'https://inari.jp/en/',
              coordinates: { lat: 34.9671, lng: 135.7727 },
              rating: 4.9,
              userRatingCount: 94100,
              verified: true,
              photoUrl:
                'https://images.unsplash.com/photo-1478436127897-769e1b3f0f36?q=80&w=800&auto=format&fit=crop',
            },
          ],
          afternoon: [
            {
              title: 'Nishiki Market Tasting & Teramachi Arcades',
              description:
                'Sample tamagoyaki, roasted chestnut sweets, and knife-maker workshops before browsing antique bookshops on Teramachi.',
              location: 'Downtown Kyoto',
              link: '',
              coordinates: { lat: 35.005, lng: 135.7649 },
              rating: 4.6,
              userRatingCount: 41800,
              verified: true,
            },
          ],
          evening: [],
        },
      ],
      travelTips: {
        weatherExpectations:
          'Crisp, dry, and sunny autumn days averaging 14°C to 21°C (57°F to 70°F) in Tokyo. Kyoto mornings are slightly cooler near the river with clear blue skies.',
        whatToPack: [
          'Slip-on walking shoes',
          'Light merino overshirt',
          'Compact rain shell',
          'Coin pouch',
          'Suica / ICOCA in Wallet',
        ],
        typicalPricing:
          'Mid-range daily budget: ¥12,000–¥18,000 (~$80–$120 USD) covering local meals, temples, and metro rides. Shinkansen Tokyo–Kyoto runs ~¥14,000 ($93 USD).',
        languageAndEtiquette:
          'Keep voices low on trains and subways. Bowing slightly is the standard greeting. Tipping is not practiced and can cause confusion.',
        foodAndDrink:
          'Seek out Uji hojicha soft serve, yuba tofu in Kyoto, and standing soba bars. Reserve counter kaiseki spots at least a week ahead.',
        moneySavingTips:
          'Add a digital Suica card to Apple Wallet for tap-and-go transit. Book Nozomi Shinkansen smartEX seats 21 days out for discounted fares.',
      },
      accommodations: [
        {
          name: 'Trunk Hotel Yoyogi Park',
          type: 'Luxury',
          description: 'Warm cedar interiors and a serene rooftop plunge pool beside Tokyo’s lush park canopy.',
          estimatedCost: '$410/night',
        },
        {
          name: 'Ace Hotel Kyoto (Kengo Kuma Wing)',
          type: 'Mid-Range',
          description: 'Historic Karasuma brick architecture woven with tatami seating, courtyard greenery, and vinyl lounges.',
          estimatedCost: '$255/night',
        },
        {
          name: 'Piece Hostel Sanjo',
          type: 'Budget',
          description: 'Minimalist concrete design guesthouse minutes from Nishiki Market with standout espresso.',
          estimatedCost: '$95/night',
        },
      ],
      resources: [
        { title: 'SmartEX Shinkansen Seat Reservation', source: 'Official', url: 'https://smart-ex.jp/en/' },
        { title: 'Kyoto Cultural Etiquette Handbook', source: 'Blog', url: 'https://kyoto.travel/en/' },
      ],
    },
    {
      tripTitle: 'Design & Gastronomy Express: Slow Cafés and Crafts',
      summary:
        'An alternate slower-paced edition trading summit climbs for extra ceramic galleries, garden pavilions, and neighborhood listening bars.',
      schedule: [
        {
          day: 'Day 1',
          date: '2026-10-14',
          mainTransport: 'Walkable Yamanote & Omotesando',
          morning: [
            {
              title: 'Daikanyama T-Site Books & Espresso',
              description: 'Browse architecture monographs surrounded by camphor trees.',
              location: 'Daikanyama, Tokyo',
              link: '',
              coordinates: { lat: 35.6486, lng: 139.6997 },
              rating: 4.7,
              verified: true,
            },
          ],
          afternoon: [],
          evening: [],
        },
      ],
      travelTips: {
        weatherExpectations: 'Mild autumn afternoons around 19°C.',
        whatToPack: ['Breathable layers', 'Crossbody tote'],
        typicalPricing: '$120–180 daily',
        languageAndEtiquette: 'Reserve gallery cafes ahead on weekends.',
        foodAndDrink: 'Single-origin kissaten toast sets & Uji sencha.',
        moneySavingTips: 'Use 24-hour Tokyo Metro passes on museum days.',
      },
      accommodations: [
        {
          name: 'Nohga Hotel Kiyomizu Kyoto',
          type: 'Mid-Range',
          description: 'Curated local art, artisan bakery, and rooftop meditation terrace.',
          estimatedCost: '$220/night',
        },
      ],
      resources: [],
    },
  ],
};

export const SAMPLE_SAVED_TRIPS: SavedTrip[] = [
  {
    id: 'sample-tokyo-kyoto',
    timestamp: Date.now(),
    formData: {
      ...SAMPLE_ITINERARY_FORM,
      startDate: '2026-12-08',
      endDate: '2026-12-15',
    },
    response: SAMPLE_ITINERARY_RESPONSE,
  },
  {
    id: 'sample-barcelona',
    timestamp: Date.now() - 86400000,
    formData: {
      destination: 'Barcelona',
      startDate: '2026-12-12',
      endDate: '2026-12-15',
      travelers: { count: 4, ages: '38, 36, 9, 6' },
      mode: AdventureMode.FAMILY,
      pace: 'Balanced',
      budget: 'Mid-Range',
      preferences: 'Architecture, beaches, vegetarian tapas',
    },
    response: {
      options: [
        {
          ...SAMPLE_ITINERARY_RESPONSE.options[0],
          tripTitle: 'Barcelona Family Adventure: Peaks, Beaches & Vegetarian Feasts',
          schedule: SAMPLE_ITINERARY_RESPONSE.options[0].schedule.map((d) => ({
            ...d,
            morning: d.morning.map((a) => ({ ...a, photoUrl: undefined })),
            afternoon: d.afternoon.map((a) => ({ ...a, photoUrl: undefined })),
            evening: d.evening.map((a) => ({ ...a, photoUrl: undefined })),
          })),
        },
      ],
    },
  },
  {
    id: 'sample-honshu-past',
    timestamp: Date.now() - 172800000,
    formData: {
      destination: 'Japan',
      startDate: '2026-03-14',
      endDate: '2026-03-21',
      travelers: { count: 2, ages: '31, 29' },
      mode: AdventureMode.MIXED,
      pace: 'Balanced',
      budget: 'Mid-Range',
      preferences: 'Mountain trails, hot springs, historic castles',
    },
    response: {
      options: [
        {
          ...SAMPLE_ITINERARY_RESPONSE.options[0],
          tripTitle: 'Volcanoes, Snow Monkeys and Ninjas: The Central Honshu Circuit',
          schedule: SAMPLE_ITINERARY_RESPONSE.options[0].schedule.map((d) => ({
            ...d,
            morning: d.morning.map((a) => ({ ...a, photoUrl: undefined })),
            afternoon: d.afternoon.map((a) => ({ ...a, photoUrl: undefined })),
            evening: d.evening.map((a) => ({ ...a, photoUrl: undefined })),
          })),
        },
      ],
    },
  },
];

export const SAMPLE_JOURNALS: Journal[] = [
  {
    id: 'sample-journal-japan',
    title: 'Tokyo & Kyoto — Autumn Field Notes',
    tripId: 'sample-tokyo-kyoto',
    destination: 'Tokyo & Kyoto',
    createdAt: Date.now() - 86400000 * 3,
    entries: [
      {
        id: 'mem-1',
        timestamp: Date.now() - 86400000 * 2,
        text: 'Beat the crowds at Senso-ji right at 6:45 AM. The smell of incense drifting through the cedar eaves and fresh melon-pan from a side alley bakery was unforgettable.',
        image:
          'https://images.unsplash.com/photo-1540959733332-eab4deabeeaf?q=80&w=800&auto=format&fit=crop',
        location: {
          lat: 35.7148,
          lng: 139.7967,
          label: 'Asakusa, Tokyo',
        },
      },
      {
        id: 'mem-2',
        timestamp: Date.now() - 86400000 * 1.5,
        text: 'Found a tiny six-seat kissaten two blocks behind Nezu Museum — hand-whipped hojicha latte and jazz vinyl spinning in complete calm.',
        image:
          'https://images.unsplash.com/photo-1503899036084-c55cdd92da26?q=80&w=800&auto=format&fit=crop',
        location: {
          lat: 35.6621,
          lng: 139.717,
          label: 'Minami-Aoyama, Tokyo',
        },
      },
      {
        id: 'mem-3',
        timestamp: Date.now() - 86400000 * 0.5,
        text: 'Golden hour climbing Ninenzaka stone steps in Higashiyama. Picked up two hand-thrown celadon tea cups from a family kiln.',
        image:
          'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=800&auto=format&fit=crop',
        location: {
          lat: 34.9977,
          lng: 135.7808,
          label: 'Higashiyama, Kyoto',
        },
      },
    ],
  },
];


