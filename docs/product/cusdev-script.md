# Interview guide

Method: The Mom Test. We ask about what already happened, not about our idea. The product is not mentioned until the conversation is over.

## Who counts

A person who, in the last three months, shared recurring costs with flatmates or paid for a group trip with at least two other people. Friends and classmates outside this description do not count.

## Before the call

- One interviewer, 10 minutes, notes during the call.
- Ask: "Можно я буду записывать ответы? Имя нигде не укажу."
- Write down exact words, numbers and dates.

## Questions (in Russian, as asked)

1. С кем вы живёте или куда последний раз ездили компанией? Сколько вас было?
2. Вспомните последнюю общую покупку. Кто платил и что было дальше?
3. Как остальные вернули деньги? Через сколько дней?
4. Где вы записываете, кто сколько потратил? Покажете или опишете последнюю запись?
5. Когда в последний раз кто-то забыл вернуть или вы не сошлись в сумме? Расскажите, как это было.
6. Чем это закончилось? Сколько денег или времени потеряли?
7. Что вы уже пробовали, чтобы считать проще? Почему бросили или почему до сих пор пользуетесь?
8. Платили ли вы за какое-нибудь приложение для денег или поездок? За какое и сколько?
9. Что я не спросил, а стоило?

Follow-ups: "А потом?", "Сколько это было в тенге?", "Когда это было?"

## Asking for commitment (last minute of the call)

Pick one that fits, and record the answer as given:

- Познакомите с соседями или друзьями, с которыми делите расходы?
- Готовы на этой неделе вести общие расходы у нас всей квартирой и созвониться ещё раз?

"Классная идея" and "я бы пользовался" are recorded as no commitment.

## Written interviews

The same questions are on `/interview`. A link `/interview?by=<name>` shows who shared it. During a call the interviewer opens `/interview?mode=call&by=<name>` and types the answers. Written answers are marked as such in the log: they are weaker evidence than a conversation, because nobody asks a follow-up.

The log is exported with `node apps/api/src/interviews.ts`.

## Banned

- "Вы бы пользовались приложением, которое...?"
- "Сколько бы вы заплатили?"
- Any description of Bolisu before question 9 is answered.
