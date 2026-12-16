import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import "./studio.css";

export default function Markdown({ text }: { text: string }) {
  return (
    <article className="community">
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        disallowedElements={["img", "input"]}
      >
        {text}
      </ReactMarkdown>
    </article>
  );
}
