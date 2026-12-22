using System.Text;

namespace Workouterr.Api.Infrastructure.Cli;

/// <summary>Reads a secret typed at the terminal (a password, an API key) without showing it.</summary>
public static class HiddenInput
{
    public static string ReadLine(string prompt)
    {
        Console.Write(prompt);
        var line = new StringBuilder();
        while (true)
        {
            // intercept: true keeps the key from being echoed.
            var key = Console.ReadKey(intercept: true);
            if (key.Key == ConsoleKey.Enter)
            {
                Console.WriteLine();
                return line.ToString();
            }

            if (key.Key == ConsoleKey.Backspace)
            {
                if (line.Length > 0)
                {
                    line.Length--;
                }
            }
            else if (!char.IsControl(key.KeyChar))
            {
                line.Append(key.KeyChar);
            }
        }
    }
}
