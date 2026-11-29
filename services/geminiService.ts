import { GoogleGenAI, Type } from "@google/genai";
import { TripFormData, GeneratedResponse } from "../types";

export const generateItinerary = async (
  formData: TripFormData,
  refinementInstructions?: string,
  previousItinerary?: GeneratedResponse
): Promise<GeneratedResponse> => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not set. Please ensure it is configured in your environment.");
  }
  const ai = new GoogleGenAI({ apiKey });

  let prompt = `
    Create 2 distinct, adventure-themed travel itinerary options for a trip to ${formData.destination}.
    
    Trip Details:
    - Dates: ${formData.startDate} to ${formData.endDate}
    - Travelers: ${formData.travelers.count} person(s), Ages: ${formData.travelers.ages}
    - Adventure Mode: ${formData.mode}
    - Specific Likes/Dislikes: ${formData.preferences}
    
    CRITICAL REQUIREMENTS:
    1. Provide 2 DIFFERENT trip options.
    2. Split EACH day into Morning, Afternoon, and Evening activities.
    3. Be THOROUGH. Do not leave time slots empty.
    4. Provide estimated Latitude and Longitude for EVERY activity.
    5. **ACCOMMODATION**: Recommend 3 specific places to stay (1 Budget, 1 Mid-Range, 1 Luxury) for this specific itinerary.
    6. **COMMUNITY LINKS**: Generate 3-4 distinct search URLs or direct links for:
       - A Reddit search URL for tips on this specific destination and trip duration (e.g. "5 days in London reddit").
       - A TripAdvisor forum search URL.
       - An official tourism board link.
  `;

  if (refinementInstructions) {
    prompt += `
    
    REFINEMENT INSTRUCTIONS:
    The user wants to adjust the previous options. Keep what already works well and strictly apply this feedback:
    "${refinementInstructions}"
    `;

    if (previousItinerary) {
      prompt += `

    PREVIOUS ITINERARY TO ADJUST (JSON):
    ${JSON.stringify(previousItinerary)}
    `;
    }
  }

  // Upgraded to GA gemini-3.6-flash with thinking disabled for fast structured generation
  const response = await ai.models.generateContent({
    model: "gemini-3.6-flash",
    contents: prompt,
    config: {
      thinkingConfig: { thinkingBudget: 0 },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          options: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                tripTitle: { type: Type.STRING },
                summary: { type: Type.STRING },
                travelTips: {
                   type: Type.OBJECT,
                   properties: {
                      weatherExpectations: { type: Type.STRING, description: "Typical weather for this time of year. INCLUDE average temperature in BOTH Celsius and Fahrenheit." },
                      whatToPack: { type: Type.ARRAY, items: { type: Type.STRING } },
                      typicalPricing: { type: Type.STRING, description: "Cost of meals, transport, etc." },
                      languageAndEtiquette: { type: Type.STRING },
                      moneySavingTips: { type: Type.STRING },
                      foodAndDrink: { type: Type.STRING, description: "Must try foods and typical drink options." }
                   },
                   required: ["weatherExpectations", "whatToPack", "typicalPricing", "languageAndEtiquette", "moneySavingTips", "foodAndDrink"]
                },
                accommodations: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      type: { type: Type.STRING, enum: ["Budget", "Mid-Range", "Luxury"] },
                      description: { type: Type.STRING },
                      estimatedCost: { type: Type.STRING }
                    },
                    required: ["name", "type", "description", "estimatedCost"]
                  }
                },
                resources: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING, description: "e.g. 'Reddit: Tips for London'" },
                      url: { type: Type.STRING },
                      source: { type: Type.STRING, enum: ["Reddit", "TripAdvisor", "Blog", "Official"] }
                    },
                    required: ["title", "url", "source"]
                  }
                },
                schedule: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      date: { type: Type.STRING },
                      day: { type: Type.STRING },
                      mainTransport: { type: Type.STRING, description: "Major travel details for the day, if any." },
                      morning: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            title: { type: Type.STRING },
                            description: { type: Type.STRING },
                            location: { type: Type.STRING },
                            coordinates: { 
                                type: Type.OBJECT, 
                                properties: { lat: { type: Type.NUMBER }, lng: { type: Type.NUMBER } },
                                required: ["lat", "lng"]
                            },
                            link: { type: Type.STRING }
                          },
                          required: ["title", "description", "location", "link", "coordinates"]
                        }
                      },
                      afternoon: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            title: { type: Type.STRING },
                            description: { type: Type.STRING },
                            location: { type: Type.STRING },
                            coordinates: { 
                                type: Type.OBJECT, 
                                properties: { lat: { type: Type.NUMBER }, lng: { type: Type.NUMBER } },
                                required: ["lat", "lng"]
                            },
                            link: { type: Type.STRING }
                          },
                          required: ["title", "description", "location", "link", "coordinates"]
                        }
                      },
                      evening: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            title: { type: Type.STRING },
                            description: { type: Type.STRING },
                            location: { type: Type.STRING },
                            coordinates: { 
                                type: Type.OBJECT, 
                                properties: { lat: { type: Type.NUMBER }, lng: { type: Type.NUMBER } },
                                required: ["lat", "lng"]
                            },
                            link: { type: Type.STRING }
                          },
                          required: ["title", "description", "location", "link", "coordinates"]
                        }
                      }
                    },
                    required: ["date", "day", "morning", "afternoon", "evening"]
                  }
                }
              },
              required: ["tripTitle", "summary", "schedule", "travelTips", "accommodations", "resources"]
            }
          }
        },
        required: ["options"]
      }
    }
  });

  if (!response.text) {
    throw new Error("No response generated from AI.");
  }

  try {
    return JSON.parse(response.text) as GeneratedResponse;
  } catch (e) {
    console.error("Failed to parse JSON", e);
    throw new Error("Failed to parse the itinerary.");
  }
};