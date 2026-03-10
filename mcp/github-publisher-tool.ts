export type GithubPublisherToolArgs = {
  filename: string;
  content: string;
  sha?: string;
  commitMessage?: string;
  pat?: string;
  owner?: string;
  repo?: string;
};

export async function executeGithubPublisherTool(args: GithubPublisherToolArgs) {
  const { filename, content, sha, commitMessage, pat, owner, repo } = args;

  if (!filename || !content) {
    throw new Error("filename and content are required.");
  }

  const resolvedOwner = owner || "LukasPresti";
  const resolvedRepo = repo || "is322midterm-1";
  const targetFolder = "projects";
  const resolvedPat = pat || process.env.GITHUB_PAT;

  if (!resolvedPat) {
    throw new Error("GITHUB_PAT is missing. Cannot publish to GitHub.");
  }

  const path = targetFolder ? `${targetFolder}/${filename}` : filename;
  const apiUrl = `https://api.github.com/repos/${resolvedOwner}/${resolvedRepo}/contents/${path}`;

  // Base64 encode preserving UTF-8
  const encodedContent = btoa(unescape(encodeURIComponent(content)));

  const message = commitMessage || (sha ? `fix: autonomous AI update to ${filename}` : `feat: autonomous AI deployment of ${filename}`);

  const requestBody: any = {
    message,
    content: encodedContent,
  };

  if (sha) {
    requestBody.sha = sha;
  }

  const response = await fetch(apiUrl, {
    method: "PUT",
    headers: {
      "Authorization": `token ${resolvedPat}`,
      "Content-Type": "application/json",
      "Accept": "application/vnd.github.v3+json",
    },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(`GitHub API Error: ${errorData.message || response.statusText}`);
  }

  const data = await response.json();
  const liveUrl = `https://${resolvedOwner}.github.io/${resolvedRepo}/${path}`;
  
  return {
    success: true,
    file_path: data.content.path,
    commit_sha: data.commit.sha,
    live_url: liveUrl
  };
}
