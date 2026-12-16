import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import "./studio.css";

export default function Markdown({
  text,
  components,
}: {
  text: string;
  components?: Components;
}) {
  return (
    <article className="community">
      <ReactMarkdown
        components={components}
        skipHtml
        remarkPlugins={[remarkGfm]}
        disallowedElements={["img", "input"]}
      >
        {text}
      </ReactMarkdown>
    </article>
  );
}
