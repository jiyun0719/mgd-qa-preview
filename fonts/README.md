# 폰트 / Fonts

모두 **상업용 무료** 폰트이며, 각 라이선스 원문을 이 폴더에 함께 두었습니다.
인터넷(cdn) 없이 로컬 번들로만 동작합니다.

| 파일 | 폰트 | 라이선스 | 저작권자 | 용도 |
|---|---|---|---|---|
| `Pretendard-Regular.woff2` (400) | Pretendard | **SIL Open Font License 1.1** | Kil Hyung-jin (orioncactus) | 한글 · 숫자 · UI 전반 |
| `Pretendard-SemiBold.woff2` (600) | Pretendard | **SIL Open Font License 1.1** | Kil Hyung-jin (orioncactus) | 강조 텍스트 |
| `Pretendard-Bold.woff2` (700) | Pretendard | **SIL Open Font License 1.1** | Kil Hyung-jin (orioncactus) | 제목 · 금액 |
| `PlayfairDisplay-Latin.woff2` (400–700) | Playfair Display | **SIL Open Font License 1.1** | The Playfair Display Project Authors (Claus Eggers Sørensen) | 영문 로고 · 영문 간판 장식 |
| `PlayfairDisplay-Latin-Italic.woff2` (400–700) | Playfair Display Italic | **SIL Open Font License 1.1** | The Playfair Display Project Authors (Claus Eggers Sørensen) | 타이틀 이탤릭 |

- 라이선스 원문: `Pretendard-OFL.txt`, `PlayfairDisplay-OFL.txt`
- Playfair Display는 **latin 서브셋**만 번들했고, `@font-face`의 `unicode-range: U+0020-007E` 로
  ASCII(영문·기본 기호)에만 적용됩니다. 한글·원화(₩)·별표(★) 등은 Pretendard로 대체됩니다.
- 출처: Pretendard <https://github.com/orioncactus/pretendard> · Playfair Display <https://fonts.google.com/specimen/Playfair+Display>
