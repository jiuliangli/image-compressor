#!/usr/bin/env node

/**
 * 图片压缩 MCP 服务器
 * 支持三种模式：
 * 1. 指定单个图片文件路径，直接压缩
 * 2. 指定目录路径，递归扫描并压缩所有图片
 * 3. 自动检测 Git 仓库变更的图片 / 扫描常见静态资源目录
 */

const { Server } = require('@modelcontextprotocol/sdk/server/index.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} = require('@modelcontextprotocol/sdk/types.js');
const { execFileSync } = require('child_process');
const fs = require("fs");
const path = require("path");
const https = require('https');
const packageJson = require('./package.json');

// 配置
const urls = ["tinyjpg.com", "tinypng.com"];
const imgsInclude = ['.png', '.jpg', '.jpeg'];
const filesExclude = [
  'node_modules', 'dist', 'build', '.git', 'config',
  'coverage', '.next', '.nuxt', 'target', 'out'
];

// 常见的静态资源目录
// 如果需要添加更多目录，请在这里添加
const commonImageDirs = [
  'assets', 'images', 'image', 'img',
  'static', 'public', 'resources',
  'src/assets', 'src/images', 'src/image', 'src/img',
  'public/assets', 'public/images', 'static/assets', 'static/images'
];

const gitImagePatterns = ['*.png', '*.jpg', '*.jpeg'];

const config = {
  maxSize: 5242880, // 5MB
};

// 创建 MCP 服务器
const server = new Server(
  {
    name: "image-compressor",
    version: packageJson.version,
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// 注册工具列表
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "compress_images",
        description: "压缩图片文件（.png/.jpg/.jpeg，单文件上限 5MB）。支持三种模式：1) 传入 target 为单个图片文件路径，直接压缩该文件；2) 传入 target 为目录路径，递归扫描该目录下所有图片并压缩；3) 不传 target 时，自动检测 Git 仓库中变更的图片或扫描常见静态资源目录。可通过 outputPath 指定压缩后的保存路径，未指定时原地覆盖原文件。",
        inputSchema: {
          type: "object",
          properties: {
            target: {
              type: "string",
              description: "图片文件的绝对路径或包含图片的目录绝对路径。传入文件路径时直接压缩该文件，传入目录路径时递归扫描并压缩目录下所有图片。",
            },
            outputPath: {
              type: "string",
              description: "可选。压缩后文件的保存路径。仅在 target 为单个文件时生效。可以是完整文件路径（如 /path/to/output.png）或目录路径（压缩文件将保存到该目录下，文件名不变）。未指定时原地覆盖原文件。",
            },
            rootDir: {
              type: "string",
              description: "可选。项目根目录绝对路径。仅在未传 target 时生效，用于 Git 仓库检测或静态目录扫描。",
            },
          },
          required: [],
          additionalProperties: false,
        },
      },
    ],
  };
});

// 处理工具调用
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name } = request.params;
  const args = request.params.arguments || {};

  try {
    switch (name) {
      case "compress_images":
        return await compressImages(args);

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error) {
    return {
      content: [
        {
          type: "text",
          text: `❌ 错误: ${error.message}`,
        },
      ],
      isError: true,
    };
  }
});

function runGit(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function runGitBuffer(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function resolveRootDir(rootDir) {
  if (rootDir !== undefined) {
    if (typeof rootDir !== 'string' || rootDir.trim() === '') {
      throw new Error('rootDir 必须是非空字符串');
    }

    const resolvedRootDir = path.resolve(rootDir);
    if (!fs.existsSync(resolvedRootDir) || !fs.statSync(resolvedRootDir).isDirectory()) {
      throw new Error(`rootDir 不存在或不是目录: ${resolvedRootDir}`);
    }

    return resolvedRootDir;
  }

  const envCandidates = [
    process.env.IMAGE_COMPRESSOR_ROOT,
    process.env.CURSOR_WORKSPACE_ROOT,
    process.env.CURSOR_WORKSPACE_PATH,
    process.env.INIT_CWD,
    process.env.PWD,
    process.cwd(),
  ].filter(Boolean);

  for (const candidate of envCandidates) {
    const resolvedCandidate = path.resolve(candidate);
    if (fs.existsSync(resolvedCandidate) && fs.statSync(resolvedCandidate).isDirectory()) {
      return resolvedCandidate;
    }
  }

  return process.cwd();
}

function getGitRoot(rootDir) {
  return runGit(['rev-parse', '--show-toplevel'], rootDir).trim();
}

// 检查是否是 Git 仓库
function isGitRepo(rootDir) {
  try {
    getGitRoot(rootDir);
    return true;
  } catch {
    return false;
  }
}

function toRelativePath(baseDir, targetPath) {
  return path.relative(baseDir, targetPath).split(path.sep).join('/');
}

function collectImageFile(fullPath, displayPath) {
  if (!fs.existsSync(fullPath)) {
    return null;
  }

  const stats = fs.statSync(fullPath);
  if (!stats.isFile()) {
    return null;
  }

  const extname = path.extname(fullPath).toLowerCase();
  if (!imgsInclude.includes(extname)) {
    return null;
  }

  if (stats.size > config.maxSize) {
    return null;
  }

  return {
    path: fullPath,
    name: path.basename(fullPath),
    relativePath: displayPath,
    size: stats.size,
  };
}

function parseNullSeparatedOutput(output) {
  return output
    .toString('utf-8')
    .split('\0')
    .map(item => item.trim())
    .filter(Boolean);
}

function collectGitPaths(targetSet, gitRoot, args) {
  const output = runGitBuffer(args, gitRoot);
  parseNullSeparatedOutput(output).forEach(filePath => {
    targetSet.add(filePath);
  });
}

// 从 Git 获取更改的图片文件
function getChangedImagesFromGit(rootDir) {
  try {
    const gitRoot = getGitRoot(rootDir);
    const changedPaths = new Set();

    // 未暂存的修改
    collectGitPaths(
      changedPaths,
      gitRoot,
      ['diff', '--name-only', '-z', '--diff-filter=AM', '--', ...gitImagePatterns]
    );

    // 已暂存的新增/修改
    collectGitPaths(
      changedPaths,
      gitRoot,
      ['diff', '--cached', '--name-only', '-z', '--diff-filter=AM', '--', ...gitImagePatterns]
    );

    // 未跟踪文件
    collectGitPaths(
      changedPaths,
      gitRoot,
      ['ls-files', '-z', '-o', '--exclude-standard', '--', ...gitImagePatterns]
    );

    return Array.from(changedPaths)
      .map(filePath => {
        const fullPath = path.resolve(gitRoot, filePath);
        return collectImageFile(fullPath, filePath);
      })
      .filter(Boolean);
  } catch (error) {
    throw new Error(`获取 Git 状态失败: ${error.message}`);
  }
}

// 扫描常见的静态资源目录
function scanCommonImageDirs(rootDir) {
  const imageFiles = [];
  const seenPaths = new Set();

  // 检查每个常见目录
  commonImageDirs.forEach(dir => {
    const absoluteDir = path.resolve(rootDir, dir);
    if (fs.existsSync(absoluteDir) && fs.statSync(absoluteDir).isDirectory()) {
      scanDirectory(absoluteDir, imageFiles, seenPaths, rootDir);
    }
  });

  return imageFiles;
}

// 递归扫描目录
function scanDirectory(dir, fileList, seenPaths, rootDir) {
  try {
    const files = fs.readdirSync(dir);
    files.forEach(file => {
      const fPath = path.join(dir, file);
      const stats = fs.statSync(fPath);

      if (stats.isFile()) {
        const normalizedPath = path.normalize(fPath);
        if (!seenPaths.has(normalizedPath)) {
          const imageFile = collectImageFile(fPath, toRelativePath(rootDir, fPath));
          if (imageFile) {
            fileList.push(imageFile);
            seenPaths.add(normalizedPath);
          }
        }
      } else {
        // 递归扫描子目录，但跳过排除的目录
        if (!filesExclude.includes(file) && !file.startsWith('.')) {
          scanDirectory(fPath, fileList, seenPaths, rootDir);
        }
      }
    });
  } catch (error) {
    // 忽略无法访问的目录
  }
}

// 生成请求头
function header() {
  const ip = new Array(4).fill(0).map(() => parseInt(Math.random() * 255)).join(".");
  const index = Math.round(Math.random(0, 1));
  return {
    headers: {
      "Cache-Control": "no-cache",
      "Content-Type": "application/x-www-form-urlencoded",
      "Postman-Token": Date.now(),
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/83.0.4103.116 Safari/537.36",
      "X-Forwarded-For": ip,
    },
    hostname: urls[index],
    method: "POST",
    path: "/backend/opt/shrink",
    rejectUnauthorized: false,
  };
}

// 上传文件进行压缩
function upload(file) {
  const options = header();
  return new Promise((resolve, reject) => {
    const req = https.request(options, res => {
      const chunks = [];

      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf-8');

        if (res.statusCode && res.statusCode >= 400) {
          reject(new Error(`压缩服务响应异常: HTTP ${res.statusCode}`));
          return;
        }

        try {
          const obj = JSON.parse(body);
          if (obj.error) {
            reject(new Error(obj.message || '压缩服务返回错误'));
            return;
          }

          resolve(obj);
        } catch (error) {
          reject(new Error(`压缩服务返回无效响应: ${body.slice(0, 200)}`));
        }
      });
    });

    req.on('error', error => reject(error));
    req.write(file);
    req.end();
  });
}

// 下载压缩后的文件
function download(url) {
  const options = new URL(url);
  return new Promise((resolve, reject) => {
    const req = https.request(options, res => {
      const chunks = [];

      if (res.statusCode && res.statusCode >= 400) {
        reject(new Error(`下载压缩文件失败: HTTP ${res.statusCode}`));
        return;
      }

      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve(Buffer.concat(chunks)));
    });

    req.on('error', error => reject(error));
    req.end();
  });
}

// 格式化文件大小
function formatSize(bytes) {
  if (bytes >= 1048576) {
    return (bytes / 1048576).toFixed(2) + ' MB';
  } else if (bytes >= 1024) {
    return (bytes / 1024).toFixed(2) + ' KB';
  } else {
    return bytes + ' B';
  }
}

// 压缩单个文件
// outputPath: 可选，指定压缩后文件的保存路径；未指定时原地覆盖原文件
async function compressSingleFile(file, outputPath) {
  const backupPath = file.path + '.bak';
  let backupCreated = false;

  // 确定最终写入路径
  let writePath = file.path;
  if (outputPath) {
    const resolved = path.resolve(outputPath);
    if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
      writePath = path.join(resolved, path.basename(file.path));
    } else {
      const dir = path.dirname(resolved);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      writePath = resolved;
    }
  }

  const isInPlace = (writePath === file.path);

  try {
    const fpath = fs.readFileSync(file.path);
    const { output = {} } = await upload(fpath);

    if (!output.url) {
      throw new Error('压缩服务返回无效响应');
    }

    const data = await download(output.url);
    if (!data) {
      throw new Error('下载压缩文件失败');
    }

    if (isInPlace) {
      fs.copyFileSync(file.path, backupPath);
      backupCreated = true;
    }

    fs.writeFileSync(writePath, data);
    const miniSize = fs.statSync(writePath).size;
    const saved = file.size - miniSize;
    const ratio = ((file.size - miniSize) / file.size * 100).toFixed(2);

    if (isInPlace && fs.existsSync(backupPath)) {
      fs.unlinkSync(backupPath);
    }

    return {
      ...file,
      outputPath: writePath,
      miniSize,
      saved,
      ratio,
    };
  } catch (error) {
    if (isInPlace && backupCreated && fs.existsSync(backupPath)) {
      fs.copyFileSync(backupPath, file.path);
      fs.unlinkSync(backupPath);
    }

    throw new Error(`${file.name}: ${error.message}`);
  }
}

// 生成压缩结果文本
function generateResultText(successResults, errorResults) {
  let text = '';

  if (successResults.length > 0) {
    text += `✅ 压缩完成\n\n`;
    text += `成功: ${successResults.length} 张\n`;
    text += `| 文件名 | 原始大小 | 压缩后 | 节省 | 压缩比 |\n`;
    text += `|--------|----------|--------|------|--------|\n`;

    successResults.forEach(item => {
      const outInfo = (item.outputPath && item.outputPath !== item.path) ? ` → ${item.outputPath}` : '';
      text += `| ${item.name}${outInfo} | ${formatSize(item.size)} | ${formatSize(item.miniSize)} | ${formatSize(item.saved)} | ${item.ratio}% |\n`;
    });

    // 计算总计
    const totalSize = successResults.reduce((sum, item) => sum + item.size, 0);
    const totalMiniSize = successResults.reduce((sum, item) => sum + item.miniSize, 0);
    const totalSaved = totalSize - totalMiniSize;
    const totalRatio = ((totalSize - totalMiniSize) / totalSize * 100).toFixed(2);

    text += `\n总计节省: ${formatSize(totalSaved)} (${totalRatio}%)\n`;
  }

  if (errorResults.length > 0) {
    if (text) text += '\n';
    text += `❌ 压缩失败\n\n`;
    text += `失败: ${errorResults.length} 张\n`;
    errorResults.forEach(err => {
      text += `- ${err.file}: ${err.error}\n`;
    });
  }

  return text || '✅ 没有需要压缩的图片文件';
}

// 扫描指定目录下的所有图片（不限于 commonImageDirs）
function scanAllImagesInDirectory(dir) {
  const imageFiles = [];
  const seenPaths = new Set();
  scanDirectory(dir, imageFiles, seenPaths, dir);
  return imageFiles;
}

// 压缩图片工具
async function compressImages(args = {}) {
  let imageFiles = [];
  let mode = '';
  let workingRoot = '';

  // 优先处理 target 参数：支持单个文件或任意目录
  if (args.target) {
    const target = path.resolve(args.target);

    if (!fs.existsSync(target)) {
      throw new Error(`目标路径不存在: ${target}`);
    }

    const stats = fs.statSync(target);

    if (stats.isFile()) {
      // 单个文件模式
      mode = '单文件';
      workingRoot = path.dirname(target);
      const imageFile = collectImageFile(target, path.basename(target));
      if (imageFile) {
        imageFiles = [imageFile];
      } else {
        const ext = path.extname(target).toLowerCase();
        if (!imgsInclude.includes(ext)) {
          throw new Error(`不支持的文件格式: ${ext}（仅支持 ${imgsInclude.join(', ')}）`);
        }
        if (stats.size > config.maxSize) {
          throw new Error(`文件过大: ${formatSize(stats.size)}（上限 ${formatSize(config.maxSize)}）`);
        }
      }
    } else if (stats.isDirectory()) {
      // 指定目录模式：递归扫描该目录下所有图片
      mode = '指定目录';
      workingRoot = target;
      imageFiles = scanAllImagesInDirectory(target);
    } else {
      throw new Error(`目标路径既不是文件也不是目录: ${target}`);
    }
  } else {
    // fallback：原有逻辑（Git 仓库 / 常见静态资源目录）
    const resolvedRootDir = resolveRootDir(args.rootDir);
    workingRoot = resolvedRootDir;

    if (isGitRepo(resolvedRootDir)) {
      mode = 'Git 仓库';
      workingRoot = getGitRoot(resolvedRootDir);
      imageFiles = getChangedImagesFromGit(workingRoot);
    } else {
      mode = '静态资源目录';
      imageFiles = scanCommonImageDirs(resolvedRootDir);
    }
  }

  if (imageFiles.length === 0) {
    return {
      content: [
        {
          type: "text",
          text: `✅ 没有找到需要压缩的图片文件\n\n检测模式: ${mode}\n扫描目录: ${workingRoot}`,
        },
      ],
    };
  }

  // 执行压缩
  const successResults = [];
  const errorResults = [];

  // outputPath 仅在单文件模式下生效
  const singleFileOutputPath = (mode === '单文件' && args.outputPath) ? args.outputPath : null;

  for (const file of imageFiles) {
    try {
      const result = await compressSingleFile(file, singleFileOutputPath);
      successResults.push(result);
    } catch (error) {
      errorResults.push({
        file: file.name,
        error: error.message,
      });
    }
  }

  // 生成结果文本
  const resultText = generateResultText(successResults, errorResults);

  return {
    content: [
      {
        type: "text",
        text: `${resultText}\n检测模式: ${mode}\n扫描目录: ${workingRoot}`,
      },
    ],
  };
}

// 启动服务器
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`🚀 Image Compressor MCP Server v${packageJson.version} running on stdio`);
}

main().catch((error) => {
  console.error("Fatal error in main():", error);
  process.exit(1);
});