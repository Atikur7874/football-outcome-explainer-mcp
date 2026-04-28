export function toolError(message: string, suggestions: string[] = []): {
  content: Array<{ type: "text"; text: string }>;
  isError: true;
  structuredContent: {
    error: string;
    suggestions: string[];
  };
} {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify({ error: message, suggestions }),
      },
    ],
    isError: true,
    structuredContent: {
      error: message,
      suggestions,
    },
  };
}
