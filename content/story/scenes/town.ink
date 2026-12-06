// Plum, Orin and Bea. The first choice stands for what has happened before the child comes close.
VAR roof_pair_seen = false
VAR all_home = false
VAR followers = false
VAR home = 3
-> town_three

=== town_three ===
* [come by before finding anyone]
    -> alone
* [come by with Gearlings from the long grass following]
    ~ followers = true
    -> with_followers
* [come by with the two from Plum's roof following]
    ~ followers = true
    ~ roof_pair_seen = true
    -> with_followers
* [come by after all ten are home for good]
    ~ all_home = true
    ~ home = 10
    ~ roof_pair_seen = true
    -> after_home

= alone
* [go close to Plum]
    >> any:plum.alone
* [go close to Orin]
    >> any:orin.alone
* [go close to Bea]
    >> any:bea.alone
-
-> END

= with_followers
* [go close to Plum]
    { roof_pair_seen:
        >> plum.roof.01 # needs: roof_pair_seen
    - else:
        >> any:plum.followers # needs: followers
    }
* [go close to Orin]
    >> any:orin.followers # needs: followers
* [go close to Bea]
    >> any:bea.followers # needs: followers
-
-> END

= after_home
* [go close to Plum]
    >> any:plum.after # needs: all_home
* [go close to Orin]
    >> any:orin.after # needs: all_home
* [go close to Bea]
    >> any:bea.after # needs: all_home
-
-> END
