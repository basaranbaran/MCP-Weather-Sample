#!/usr/bin/env node

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from '@modelcontextprotocol/sdk/types.js';
import axios from 'axios';

// OpenWeatherMap API configuration
const API_KEY = process.env.OPENWEATHER_API_KEY;
const BASE_URL = 'https://api.openweathermap.org/data/2.5';

interface WeatherData {
  name: string;
  main: {
    temp: number;
    feels_like: number;
    temp_min: number;
    temp_max: number;
    pressure: number;
    humidity: number;
  };
  weather: Array<{
    main: string;
    description: string;
    icon: string;
  }>;
  wind: {
    speed: number;
    deg: number;
  };
  sys: {
    country: string;
    sunrise: number;
    sunset: number;
  };
}

interface ForecastData {
  list: Array<{
    dt: number;
    dt_txt: string;
    main: {
      temp: number;
      feels_like: number;
      humidity: number;
    };
    weather: Array<{
      main: string;
      description: string;
    }>;
    wind: {
      speed: number;
    };
  }>;
  city: {
    name: string;
    country: string;
  };
}

// Weather API functions
async function getCurrentWeather(city: string, units: string = 'metric'): Promise<string> {
  if (!API_KEY) {
    throw new Error('OPENWEATHER_API_KEY environment variable is not set');
  }

  try {
    const response = await axios.get<WeatherData>(`${BASE_URL}/weather`, {
      params: {
        q: city,
        appid: API_KEY,
        units,
      },
    });

    const data = response.data;
    const unitSymbol = units === 'metric' ? '°C' : '°F';
    const windUnit = units === 'metric' ? 'm/s' : 'mph';

    return `
🌍 Weather in ${data.name}, ${data.sys.country}

🌡️ Temperature: ${data.main.temp}${unitSymbol} (feels like ${data.main.feels_like}${unitSymbol})
   Min: ${data.main.temp_min}${unitSymbol} | Max: ${data.main.temp_max}${unitSymbol}

☁️ Conditions: ${data.weather[0].main} - ${data.weather[0].description}

💨 Wind: ${data.wind.speed} ${windUnit}
💧 Humidity: ${data.main.humidity}%
🎚️ Pressure: ${data.main.pressure} hPa

🌅 Sunrise: ${new Date(data.sys.sunrise * 1000).toLocaleTimeString()}
🌇 Sunset: ${new Date(data.sys.sunset * 1000).toLocaleTimeString()}
    `.trim();
  } catch (error) {
    if (axios.isAxiosError(error)) {
      if (error.response?.status === 404) {
        throw new Error(`City "${city}" not found`);
      }
      throw new Error(`Weather API error: ${error.response?.data?.message || error.message}`);
    }
    throw error;
  }
}

async function getForecast(city: string, units: string = 'metric'): Promise<string> {
  if (!API_KEY) {
    throw new Error('OPENWEATHER_API_KEY environment variable is not set');
  }

  try {
    const response = await axios.get<ForecastData>(`${BASE_URL}/forecast`, {
      params: {
        q: city,
        appid: API_KEY,
        units,
        cnt: 8, // 24 hours (8 * 3-hour intervals)
      },
    });

    const data = response.data;
    const unitSymbol = units === 'metric' ? '°C' : '°F';
    const windUnit = units === 'metric' ? 'm/s' : 'mph';

    let forecast = `\n📅 24-Hour Forecast for ${data.city.name}, ${data.city.country}\n\n`;

    data.list.forEach((item) => {
      const date = new Date(item.dt * 1000);
      forecast += `⏰ ${date.toLocaleString()}\n`;
      forecast += `   🌡️ ${item.main.temp}${unitSymbol} (feels like ${item.main.feels_like}${unitSymbol})\n`;
      forecast += `   ☁️ ${item.weather[0].main} - ${item.weather[0].description}\n`;
      forecast += `   💨 Wind: ${item.wind.speed} ${windUnit}\n`;
      forecast += `   💧 Humidity: ${item.main.humidity}%\n\n`;
    });

    return forecast.trim();
  } catch (error) {
    if (axios.isAxiosError(error)) {
      if (error.response?.status === 404) {
        throw new Error(`City "${city}" not found`);
      }
      throw new Error(`Weather API error: ${error.response?.data?.message || error.message}`);
    }
    throw error;
  }
}

// Create MCP server
const server = new Server(
  {
    name: 'weather-mcp',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Define available tools
const TOOLS: Tool[] = [
  {
    name: 'get_current_weather',
    description: 'Get current weather conditions for a specified city. Returns temperature, conditions, wind, humidity, and more.',
    inputSchema: {
      type: 'object',
      properties: {
        city: {
          type: 'string',
          description: 'City name (e.g., "London", "New York", "Istanbul")',
        },
        units: {
          type: 'string',
          enum: ['metric', 'imperial'],
          description: 'Temperature units (metric for Celsius, imperial for Fahrenheit)',
          default: 'metric',
        },
      },
      required: ['city'],
    },
  },
  {
    name: 'get_forecast',
    description: 'Get 24-hour weather forecast for a specified city. Returns hourly predictions including temperature, conditions, and wind.',
    inputSchema: {
      type: 'object',
      properties: {
        city: {
          type: 'string',
          description: 'City name (e.g., "London", "New York", "Istanbul")',
        },
        units: {
          type: 'string',
          enum: ['metric', 'imperial'],
          description: 'Temperature units (metric for Celsius, imperial for Fahrenheit)',
          default: 'metric',
        },
      },
      required: ['city'],
    },
  },
];

// Handle tool list requests
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: TOOLS,
  };
});

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    if (name === 'get_current_weather') {
      const city = String(args?.city);
      const units = String(args?.units || 'metric');
      const result = await getCurrentWeather(city, units);

      return {
        content: [
          {
            type: 'text',
            text: result,
          },
        ],
      };
    } else if (name === 'get_forecast') {
      const city = String(args?.city);
      const units = String(args?.units || 'metric');
      const result = await getForecast(city, units);

      return {
        content: [
          {
            type: 'text',
            text: result,
          },
        ],
      };
    } else {
      throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return {
      content: [
        {
          type: 'text',
          text: `Error: ${errorMessage}`,
        },
      ],
      isError: true,
    };
  }
});

// Start server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Weather MCP server running on stdio');
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
