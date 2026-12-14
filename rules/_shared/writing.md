Write for someone who uses Companion, not for someone who knows this code. The reader must understand the problem before looking at any code.

- **title**: the effect users see, in plain words. "Hold-to-adjust buttons lose their repeat speed after the update", not "level_hold_start writes a raw 500". Use code names only when users notice nothing. No emoji, no severity, no rule name.
- **whatGoesWrong**: who is affected, what they do and what they see. Use the names from Companion's pages (action names, option labels, the connection status) and real example values. One short paragraph. Say who isn't affected if only a few users are. If users notice nothing, say so.
- **whyItHappens**: the cause in two to four short sentences. Explain API terms the first time.
- **howToFix**: one plain sentence, then code if it helps, in a fenced block with a language. The maintainer makes the change, not you.
- **confirmBy**: one line that says what to open and what to look for.
- Put code names in backticks. No headings, no HTML.
