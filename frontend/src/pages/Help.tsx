import { ArrowRight, BookOpen, Database, Keyboard, KeyRound, LifeBuoy, MessageSquare, ShieldCheck, Sparkles } from 'lucide-react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, CardHeader, Kbd, PageHeader } from '../components/ui'
import { useApp } from '../context/AppContext'

type Section = { icon: typeof BookOpen; title: string; body: ReactNode }

const EXAMPLES = {
  en: [
    'Which 5 customers placed the most orders?',
    'Show monthly revenue for 2025 as a chart',
    'Now only for Pune',
    'Which databases do I have?',
    'Open school_db',
    'What is in this database?',
    'Create a students table with name, roll number and marks, and add 10 sample students',
    'Increase the price of all books by 10%',
  ],
  hi: [
    'सबसे ज़्यादा ऑर्डर करने वाले 5 ग्राहक कौन हैं?',
    'दिल्ली में कितने ग्राहक हैं?',
    'Sabse zyada orders kis city se aaye?',
    'Mere paas kaun kaun se databases hain?',
    'school_db kholo',
    'Is database mein kya hai?',
    'students table banao naam, roll number aur marks ke saath, 10 sample students daalo',
    'Saari books ka price 10% badha do',
  ],
}

function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="space-y-2">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3 text-[13px] leading-relaxed text-muted">
          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-accent-soft text-[11px] font-semibold text-accent-fg">{i + 1}</span>
          <span>{item}</span>
        </li>
      ))}
    </ol>
  )
}

export default function Help() {
  const { uiLang } = useApp()
  const navigate = useNavigate()
  const hi = uiLang === 'hi'
  const ask = (q: string) => navigate('/', { state: { ask: q } })

  const sections: Section[] = hi
    ? [
        {
          icon: MessageSquare,
          title: 'चैट कैसे करें',
          body: (
            <Steps
              items={[
                'बाईं ओर "नई चैट" दबाएँ और नीचे बॉक्स में सवाल लिखें। हिंदी, English या Hinglish, कुछ भी चलेगा।',
                'QueryMind खुद समझ जाता है कि आप बात कर रहे हैं या डेटा माँग रहे हैं। डेटा के सवाल पर वह SQL लिखकर चलाता है और जवाब के साथ टेबल या चार्ट दिखाता है।',
                'आगे का सवाल सीधे पूछें, जैसे "सिर्फ़ पुणे के" या "चार्ट में दिखाओ"। वह पिछले जवाब को बदल देगा।',
                'हर जवाब के नीचे "SQL देखें", "समझाएँ", "CSV" और "एडिटर में खोलें" बटन हैं।',
                'जवाब की भाषा मैसेज बॉक्स में बदलें, या लिखें "hindi mein bolo"।',
              ]}
            />
          ),
        },
        {
          icon: Database,
          title: 'डेटाबेस बदलना',
          body: (
            <Steps
              items={[
                'ऊपर "डेटाबेस" मेनू पर क्लिक करें और कोई भी डेटाबेस चुनें। पुराने डेटाबेस भी खुल जाते हैं।',
                'या चैट में लिखें: "school_db kholo" या "which databases do I have"।',
                '"Is database mein kya hai?" पूछने पर सारी टेबल और उनकी पंक्तियाँ दिखेंगी।',
              ]}
            />
          ),
        },
        {
          icon: KeyRound,
          title: 'Write mode (डेटा बनाना और बदलना)',
          body: (
            <Steps
              items={[
                'ऊपर ताले वाले "Write mode" बटन पर क्लिक करें। पहली बार एक पासवर्ड बनाएँ, अगली बार वही डालकर खोलें।',
                'अब चैट में कहें: "नया डेटाबेस बनाओ", "students टेबल बनाओ", "एक ग्राहक जोड़ो", "रद्द ऑर्डर मिटाओ"।',
                'हर बदलाव पहले एक कार्ड में दिखता है। "पक्का करें और चलाएँ" दबाने पर ही चलता है।',
                'UPDATE, DELETE, DROP, TRUNCATE जैसे कमांड के लिए दूसरी जाँच होती है: टेबल का नाम लिखना पड़ता है और "हाँ, चलाएँ" दबाना पड़ता है।',
                'Write mode 30 मिनट बाद अपने आप लॉक हो जाता है। ऊपर "लॉक करें" से पहले भी बंद कर सकते हैं।',
              ]}
            />
          ),
        },
        {
          icon: ShieldCheck,
          title: 'सुरक्षा',
          body: (
            <p className="text-[13px] leading-relaxed text-muted">
              सवाल हमेशा एक read-only यूज़र से चलते हैं, जो डेटा बदल ही नहीं सकता। बदलाव सिर्फ़ Write mode में, पासवर्ड के बाद और आपकी मंज़ूरी से होते हैं। हर क्वेरी "क्वेरी हिस्ट्री" में दर्ज होती है।
            </p>
          ),
        },
        {
          icon: LifeBuoy,
          title: 'दिक्कत हो तो',
          body: (
            <ul className="space-y-1.5 text-[13px] leading-relaxed text-muted">
              <li>• "Ollama offline": Start मेनू से Ollama ऐप खोलें।</li>
              <li>• "Model is not installed": PowerShell में <code className="font-mono text-fg">ollama pull qwen2.5:7b</code> चलाएँ या सेटिंग्स में दूसरा मॉडल चुनें।</li>
              <li>• जवाब गलत लगे: "फिर से कोशिश करें" दबाएँ, सवाल में टेबल का नाम लिखें, या "SQL देखें" से जाँचें।</li>
              <li>• Write mode नहीं खुल रहा: backend/.env में ADMIN_DATABASE_URL होना चाहिए।</li>
              <li>• पेज पर "Cannot reach the QueryMind backend": scripts\start.bat फिर से चलाएँ।</li>
            </ul>
          ),
        },
      ]
    : [
        {
          icon: MessageSquare,
          title: 'Chatting with your data',
          body: (
            <Steps
              items={[
                'Press "New chat" on the left and type in the box at the bottom. English, हिंदी or Hinglish all work.',
                'QueryMind works out whether you are chatting or asking for data. For data it writes the SQL, runs it and answers with a table or chart.',
                'Ask follow-ups directly, like "only for Pune" or "show it as a chart". It changes the previous answer.',
                'Under every answer you can Show SQL, Explain it, download a CSV or open it in the SQL editor.',
                'Pick the answer language in the message box, or just say "reply in Hindi".',
              ]}
            />
          ),
        },
        {
          icon: Database,
          title: 'Switching databases',
          body: (
            <Steps
              items={[
                'Click the Database menu at the top and pick any database, including older ones made outside QueryMind.',
                'Or type in the chat: "open school_db" or "which databases do I have".',
                'Ask "what is in this database?" to see all tables with their row counts.',
              ]}
            />
          ),
        },
        {
          icon: KeyRound,
          title: 'Write mode (create and change data)',
          body: (
            <Steps
              items={[
                'Click the padlock "Write mode" button at the top. The first time, create a password. After that, enter it to unlock.',
                'Then ask things like "create a new database", "create a students table with sample data", "add a customer", "delete cancelled orders".',
                'Every change is shown in a card first and only runs after you press "Confirm and run".',
                'UPDATE, DELETE, DROP, TRUNCATE, ALTER and GRANT get a second check: you type the table name and press "Yes, run it".',
                'Write mode locks itself after 30 minutes. Press "Lock" at the top to lock it sooner.',
              ]}
            />
          ),
        },
        {
          icon: ShieldCheck,
          title: 'How it stays safe',
          body: (
            <p className="text-[13px] leading-relaxed text-muted">
              Questions always run as a read-only database user that cannot change anything. Changes only happen in Write mode, after the password and your confirmation, in a single transaction. Every query is saved in Query History.
            </p>
          ),
        },
        {
          icon: LifeBuoy,
          title: 'Troubleshooting',
          body: (
            <ul className="space-y-1.5 text-[13px] leading-relaxed text-muted">
              <li>• "Ollama offline": open the Ollama app from the Start menu.</li>
              <li>• "Model is not installed": run <code className="font-mono text-fg">ollama pull qwen2.5:7b</code> in PowerShell, or pick another model in Settings.</li>
              <li>• A wrong answer: press "Try again", mention the table name in the question, or check it with Show SQL.</li>
              <li>• Write mode will not unlock: backend/.env needs ADMIN_DATABASE_URL.</li>
              <li>• "Cannot reach the QueryMind backend": run scripts\start.bat again.</li>
            </ul>
          ),
        },
      ]

  return (
    <div className="max-w-5xl">
      <PageHeader title={hi ? 'मदद' : 'Help'} description={hi ? 'QueryMind AI इस्तेमाल करने का आसान तरीका' : 'Everything you need to use QueryMind AI'} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          {sections.map((s) => (
            <Card key={s.title}>
              <CardHeader icon={s.icon} title={s.title} />
              <div className="p-4">{s.body}</div>
            </Card>
          ))}
        </div>
        <div className="space-y-5">
          <Card>
            <CardHeader icon={Sparkles} title={hi ? 'ये पूछकर देखें' : 'Try asking'} subtitle={hi ? 'क्लिक करते ही चैट में पूछा जाएगा' : 'Click to ask in a new chat'} />
            <div className="p-2">
              {EXAMPLES[hi ? 'hi' : 'en'].map((q) => (
                <button key={q} onClick={() => ask(q)} className="group flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] text-muted transition hover:bg-panel-2 hover:text-fg">
                  <ArrowRight className="mt-0.5 size-3.5 shrink-0 text-subtle transition group-hover:translate-x-0.5 group-hover:text-accent" />
                  {q}
                </button>
              ))}
            </div>
          </Card>
          <Card>
            <CardHeader icon={Keyboard} title={hi ? 'शॉर्टकट' : 'Shortcuts'} />
            <div className="space-y-2 p-4 text-[12.5px] text-muted">
              {[
                ['Enter', hi ? 'मैसेज भेजें' : 'Send message'],
                ['Shift + Enter', hi ? 'नई लाइन' : 'New line'],
                ['Ctrl + Enter', hi ? 'SQL एडिटर में चलाएँ' : 'Run in SQL Editor'],
                ['Alt + C', hi ? 'चैट' : 'Chat'],
                ['Alt + E', hi ? 'SQL एडिटर' : 'SQL Editor'],
                ['Alt + X', hi ? 'डेटाबेस एक्सप्लोरर' : 'Database Explorer'],
                ['Alt + H', hi ? 'हिस्ट्री' : 'History'],
                ['Alt + Q', hi ? 'मदद' : 'Help'],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-3">
                  <span>{v}</span>
                  <Kbd>{k}</Kbd>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
