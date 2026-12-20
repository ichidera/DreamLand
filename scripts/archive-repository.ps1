[CmdletBinding()]
param(
    # Optional archive path; relative paths are resolved from the repository root.
    [string]$OutputPath,

    # Relative file or directory paths to include even when Git ignores them.
    [string[]]$AdditionalIncludePaths = @()
)

$ErrorActionPreference = 'Stop'
$repositoryRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))

if (-not $OutputPath) {
    $repositoryName = Split-Path -Leaf $repositoryRoot
    $timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $OutputPath = Join-Path (Split-Path -Parent $repositoryRoot) "$repositoryName-$timestamp.zip"
}
elseif (-not [IO.Path]::IsPathRooted($OutputPath)) {
    $OutputPath = Join-Path $repositoryRoot $OutputPath
}

$archivePath = [IO.Path]::GetFullPath($OutputPath)
$archiveDirectory = Split-Path -Parent $archivePath
if (-not (Test-Path -LiteralPath $archiveDirectory)) {
    New-Item -ItemType Directory -Path $archiveDirectory -Force | Out-Null
}

# Build a unique set of repository-relative paths and their source files.
$filesByRelativePath = @{}
$rootPrefix = $repositoryRoot.TrimEnd([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
$allFiles = Get-ChildItem -LiteralPath $repositoryRoot -File -Recurse -Force
foreach ($file in $allFiles) {
    $fullPath = [IO.Path]::GetFullPath($file.FullName)
    if ([string]::Equals($fullPath, $archivePath, [StringComparison]::OrdinalIgnoreCase)) {
        continue
    }

    $relativePath = $fullPath.Substring($rootPrefix.Length).Replace('\', '/')
    if ($relativePath -eq '.git' -or $relativePath.StartsWith('.git/', [StringComparison]::OrdinalIgnoreCase)) {
        continue
    }

    $filesByRelativePath[$relativePath] = $file
}

# Explicit additions may intentionally bypass .gitignore rules.
$explicitRelativePaths = @{}
foreach ($includePath in $AdditionalIncludePaths) {
    if ([IO.Path]::IsPathRooted($includePath)) {
        throw "Additional include paths must be relative to the repository root: $includePath"
    }

    $fullIncludePath = [IO.Path]::GetFullPath((Join-Path $repositoryRoot $includePath))
    if (-not $fullIncludePath.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase)) {
        throw "Additional include path escapes the repository root: $includePath"
    }
    if (-not (Test-Path -LiteralPath $fullIncludePath)) {
        throw "Additional include path does not exist: $includePath"
    }

    $includedItems = if ((Get-Item -LiteralPath $fullIncludePath).PSIsContainer) {
        Get-ChildItem -LiteralPath $fullIncludePath -File -Recurse -Force
    }
    else {
        Get-Item -LiteralPath $fullIncludePath
    }

    foreach ($item in $includedItems) {
        $fullPath = [IO.Path]::GetFullPath($item.FullName)
        if ([string]::Equals($fullPath, $archivePath, [StringComparison]::OrdinalIgnoreCase)) {
            continue
        }
        $relativePath = $fullPath.Substring($rootPrefix.Length).Replace('\', '/')
        if ($relativePath -ne '.git' -and -not $relativePath.StartsWith('.git/', [StringComparison]::OrdinalIgnoreCase)) {
            $filesByRelativePath[$relativePath] = $item
            $explicitRelativePaths[$relativePath] = $true
        }
    }
}

$relativePaths = @($filesByRelativePath.Keys | Sort-Object)
$ignoredPaths = @{}
if ($relativePaths.Count -gt 0) {
    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = New-Object System.Diagnostics.ProcessStartInfo
    $process.StartInfo.FileName = 'git'
    $process.StartInfo.Arguments = "-C `"$repositoryRoot`" check-ignore --no-index -z --stdin"
    $process.StartInfo.UseShellExecute = $false
    $process.StartInfo.RedirectStandardInput = $true
    $process.StartInfo.RedirectStandardOutput = $true
    $process.StartInfo.RedirectStandardError = $true

    try {
        if (-not $process.Start()) {
            throw 'Could not start Git to evaluate ignore rules.'
        }
    }
    catch {
        throw "Git is required to apply the repository's .gitignore rules. $($_.Exception.Message)"
    }

    # Read asynchronously while writing to stdin so large repositories cannot deadlock.
    $stdoutTask = $process.StandardOutput.ReadToEndAsync()
    $stderrTask = $process.StandardError.ReadToEndAsync()
    foreach ($relativePath in $relativePaths) {
        $process.StandardInput.Write($relativePath)
        $process.StandardInput.Write([char]0)
    }
    $process.StandardInput.Close()
    $process.WaitForExit()

    $gitOutput = $stdoutTask.GetAwaiter().GetResult()
    $gitError = $stderrTask.GetAwaiter().GetResult()
    if ($process.ExitCode -gt 1) {
        throw "Git could not evaluate ignore rules: $gitError"
    }
    foreach ($ignoredPath in $gitOutput.Split([char]0, [StringSplitOptions]::RemoveEmptyEntries)) {
        $ignoredPaths[$ignoredPath] = $true
    }
    $process.Dispose()
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
$compression = [IO.Compression.CompressionLevel]::Optimal
$zip = [IO.Compression.ZipFile]::Open($archivePath, [IO.Compression.ZipArchiveMode]::Create)
try {
    $includedCount = 0
    foreach ($relativePath in $relativePaths) {
        if ($ignoredPaths.ContainsKey($relativePath) -and -not $explicitRelativePaths.ContainsKey($relativePath)) {
            continue
        }
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $zip,
            $filesByRelativePath[$relativePath].FullName,
            $relativePath,
            $compression
        ) | Out-Null
        $includedCount++
    }
}
finally {
    $zip.Dispose()
}

Write-Host "Created archive: $archivePath"
Write-Host ("Included {0} file(s)." -f $includedCount)
