# 市场收录文件

这个目录里的 `Wu-windy__dsh-calendar-widget.yml` 是给
[awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)
的条目，目标路径是：

```text
data/plugins/Wu-windy__dsh-calendar-widget.yml
```

提交方式（只需这一个文件，不要改那边的 README）：

1. Fork `awesome-dsh-plugin/awesome-dsh-plugin`。
2. 把本文件复制到 `data/plugins/Wu-windy__dsh-calendar-widget.yml`。
3. 提交 PR，标题类似 `add Wu-windy/dsh-calendar-widget (ui)`。
4. 合并后 CI 重新生成目录，市场通常一天内收录。

前提：`https://github.com/Wu-windy/dsh-calendar-widget` 已经是一个公开仓库，
并带有 `dsh-plugin` topic；`url` / `name` 必须与实际 `owner/repo` 完全一致。

如果你的 GitHub 登录名不是 `Wu-windy`，同步修改：

- 本文件的 `url` 与 `name`
- 仓库根目录 `package.json` 的 `repository` / `homepage` / `bugs`
- `README.md` 顶部的仓库链接
- `MARKET.md` 第六、七节
